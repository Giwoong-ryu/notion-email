import { supabase } from '@/lib/supabase/admin';
import { getGmailClient } from './client';
import { getHeader, getBody } from './utils';
import { handleGmailError } from './error-handler';
import { saveEmailToNotion, checkDuplicateInNotion } from '@/lib/notion/client';
import { analyzeEmail, shouldProcess, isSpamOrPromotion } from '@/lib/ai';
import { logger } from '@/lib/logger';

type SyncStatus = 'idle' | 'running' | 'success' | 'partial' | 'stopped_auth' | 'stopped_rate_limit' | 'stopped_system_error';

export interface SyncUser {
  id: string;
  gmail_token: string;
  notion_token: string;
  notion_database_id: string;
  last_processed_internal_date: string | null;
  last_sync_status: SyncStatus | null;
}

export async function processNewEmail(user: SyncUser) {
  const INITIAL_SYNC_DAYS = Number(process.env.INITIAL_SYNC_DAYS || 7);
  const DAILY_SYNC_DAYS = 1;
  const SAFE_OVERLAP_MS = 60 * 60 * 1000;

  const lastProcessed = BigInt(user.last_processed_internal_date || '0');
  const now = BigInt(Date.now());

  // 스캔 범위 계산
  let windowStartMs = 0n;
  if (lastProcessed === 0n) {
    windowStartMs = now - BigInt(INITIAL_SYNC_DAYS) * 24n * 60n * 60n * 1000n;
  } else {
    const oneDayAgo = now - BigInt(DAILY_SYNC_DAYS) * 24n * 60n * 60n * 1000n;
    const overlapStart = lastProcessed - BigInt(SAFE_OVERLAP_MS);
    windowStartMs = overlapStart > oneDayAgo ? overlapStart : oneDayAgo;
  }
  if (windowStartMs < 0n) windowStartMs = 0n;

  const afterSeconds = (windowStartMs / 1000n).toString();

  await updateUserStatus(user.id, 'running');
  logger.syncStart(user.id);

  let maxInternalDate = lastProcessed;
  let minInternalDateInBatch = 9999999999999n;
  let hasSeenAny = false;

  let pageToken: string | undefined = undefined;
  const MAX_PROCESS_LIMIT = 500;
  let processedCount = 0;
  let limitReached = false;
  let systemError: string | null = null;

  try {
    do {
      let messages: any = null;
      try {
        const gmail = getGmailClient(user.gmail_token);
        const res = await gmail.users.messages.list({
          userId: 'me',
          maxResults: 200,
          labelIds: ['INBOX'],
          q: `after:${afterSeconds}`,
          pageToken,
        });
        messages = res.data;
      } catch (e: any) {
        const shouldStop = await handleGmailError(e, user.id);
        if (shouldStop) return;
        throw e;
      }

      if (!messages?.messages?.length) break;
      pageToken = messages.nextPageToken || undefined;

      for (const msg of messages.messages) {
        if (processedCount >= MAX_PROCESS_LIMIT) {
          limitReached = true;
          pageToken = undefined;
          break;
        }

        const gmailId = msg.id as string;

        let detail: any = null;
        let internalDate = 0n;

        try {
          const gmail = getGmailClient(user.gmail_token);
          const res = await gmail.users.messages.get({ userId: 'me', id: gmailId });
          detail = res.data;
          internalDate = BigInt(detail.internalDate || '0');
        } catch (getError: any) {
          logger.error(`Gmail get error for ${gmailId}`, getError, { userId: user.id, gmailId });
          const shouldStop = await handleGmailError(getError, user.id);
          if (shouldStop) return;
          continue;
        }

        if (internalDate < windowStartMs) continue;

        hasSeenAny = true;
        if (internalDate < minInternalDateInBatch) minInternalDateInBatch = internalDate;

        try {
          // Notion 중복 체크 (GmailID로)
          const isDuplicate = await checkDuplicateInNotion(gmailId, user);
          if (isDuplicate) {
            continue;
          }

          // 이메일 정보 추출
          const subject = getHeader(detail, 'Subject') || '(No Subject)';
          const from = getHeader(detail, 'From') || '';
          const body = getBody(detail);

          // AI 분석 수행
          let analysis = null;
          try {
            const emailDate = new Date(Number(internalDate)).toISOString();
            const labels = detail.labelIds || [];
            analysis = await analyzeEmail({
              subject,
              from,
              body,
              date: emailDate,
              labels,
            });
            logger.info(`AI analysis completed for ${gmailId}`, {
              userId: user.id,
              gmailId,
              priority: analysis.priority,
              category: analysis.category,
              confidence: analysis.confidence,
              emailType: analysis.emailType,
            });
          } catch (aiError: any) {
            logger.error(`AI analysis failed for ${gmailId}`, aiError, { userId: user.id, gmailId });
            // AI 분석 실패해도 계속 진행 (분석 없이 저장)
          }

          // 스팸/프로모션 처리
          if (analysis && isSpamOrPromotion(analysis)) {
            // 스팸/프로모션은 로그만 남기고 스킵 (추후 스팸함으로 이동 구현 예정)
            await supabase.from('processing_logs').insert({
              user_id: user.id,
              gmail_id: gmailId,
              status: 'filtered',
              confidence: analysis.confidence,
              processed_at: new Date().toISOString(),
            });
            logger.emailProcessed(user.id, gmailId, 'filtered', { emailType: analysis.emailType });
            if (internalDate > maxInternalDate) maxInternalDate = internalDate;
            processedCount++;
            continue;
          }

          // 신뢰도 체크 (90% 미만이면 검토 필요 표시)
          const needsReview = analysis && !shouldProcess(analysis);

          // Notion에 이메일 저장 (AI 분석 결과 포함)
          await saveEmailToNotion(detail, user, internalDate, analysis);

          // processing_logs에 성공 기록
          await supabase.from('processing_logs').insert({
            user_id: user.id,
            gmail_id: gmailId,
            status: needsReview ? 'needs_review' : 'success',
            confidence: analysis?.confidence || null,
            processed_at: new Date().toISOString(),
          });

          if (internalDate > maxInternalDate) maxInternalDate = internalDate;
          processedCount++;
          logger.emailProcessed(user.id, gmailId, needsReview ? 'needs_review' : 'success', {
            confidence: analysis?.confidence,
          });

        } catch (processError: any) {
          logger.notionSaveError(user.id, gmailId, processError);
          // processing_logs에 실패 기록
          await supabase.from('processing_logs').insert({
            user_id: user.id,
            gmail_id: gmailId,
            status: 'failed',
            error_message: processError.message,
            processed_at: new Date().toISOString(),
          });
        }
      }
    } while (pageToken);

  } catch (e: any) {
    systemError = e?.message || 'unknown_system_error';
    logger.syncFailed(user.id, e);
  } finally {
    if (systemError) {
      await updateUserStatus(user.id, 'stopped_system_error', systemError);
      return;
    }

    // 커서 전진
    let newCursor = lastProcessed;
    let finishStatus: SyncStatus = 'success';

    if (limitReached) {
      finishStatus = 'partial';
      if (hasSeenAny && minInternalDateInBatch > lastProcessed) {
        newCursor = minInternalDateInBatch;
      }
    } else {
      finishStatus = 'success';
      if (maxInternalDate > lastProcessed) {
        newCursor = maxInternalDate;
      }
    }

    await supabase.from('users').update({
      last_sync_status: finishStatus,
      last_sync_error: null,
      last_sync_at: new Date().toISOString(),
      last_processed_internal_date: newCursor.toString(),
    }).eq('id', user.id);

    logger.syncSuccess(user.id, processedCount);
  }
}

async function updateUserStatus(userId: string, status: SyncStatus, error?: string) {
  await supabase.from('users').update({
    last_sync_status: status,
    last_sync_error: error || null,
    last_sync_at: new Date().toISOString(),
  }).eq('id', userId);
}
