import { supabase } from '@/lib/supabase/admin';
import { getGmailClient } from './client';
import { handleGmailError } from './error-handler';
import { saveEmailToNotion, checkDuplicateInNotion } from '@/lib/notion/client';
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

          // Notion에 이메일 저장
          await saveEmailToNotion(detail, user, internalDate);

          // processing_logs에 성공 기록
          await supabase.from('processing_logs').insert({
            user_id: user.id,
            gmail_id: gmailId,
            status: 'success',
            processed_at: new Date().toISOString(),
          });

          if (internalDate > maxInternalDate) maxInternalDate = internalDate;
          processedCount++;
          logger.emailProcessed(user.id, gmailId, 'success');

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
