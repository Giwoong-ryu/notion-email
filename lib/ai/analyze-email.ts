import { generateContent } from './gemini-client';
import { buildAnalysisPrompt, SPAM_KEYWORDS, NEWSLETTER_DOMAINS } from './prompts';
import { EmailAnalysis, AnalysisInput, Priority, Category, EmailType } from './types';
import { logger } from '../logger';

/**
 * 이메일 분석 메인 함수
 * - AI 분석 전 빠른 스팸/뉴스레터 체크
 * - Gemini로 상세 분석
 * - 신뢰도 90% 미만이면 수동 검토 권장
 */
export async function analyzeEmail(input: AnalysisInput): Promise<EmailAnalysis> {
  // 1. 빠른 스팸/뉴스레터 체크 (AI 호출 전)
  const quickCheck = quickSpamCheck(input);
  if (quickCheck) {
    logger.debug('Email classified by quick check', {
      from: input.from,
      emailType: quickCheck.emailType,
      confidence: quickCheck.confidence,
    });
    return quickCheck;
  }

  // 2. AI 분석
  try {
    const prompt = buildAnalysisPrompt({
      subject: input.subject,
      from: input.from,
      body: input.body,
      date: input.date,
    });

    const response = await generateContent(prompt);
    const analysis = parseAIResponse(response);

    logger.debug('AI analysis completed', {
      from: input.from,
      priority: analysis.priority,
      category: analysis.category,
      confidence: analysis.confidence,
    });

    return analysis;
  } catch (error) {
    logger.error('AI analysis failed', error, {
      from: input.from,
      subject: input.subject.substring(0, 50),
    });

    // AI 실패 시 기본 분석 결과 반환 (needs_review로 처리됨)
    return getDefaultAnalysis(input);
  }
}

/**
 * 빠른 스팸/뉴스레터 체크
 * AI 호출 없이 키워드/도메인으로 판별
 */
function quickSpamCheck(input: AnalysisInput): EmailAnalysis | null {
  const subjectLower = input.subject.toLowerCase();
  const bodyLower = input.body.toLowerCase();
  const fromLower = input.from.toLowerCase();

  // 뉴스레터 도메인 체크
  const isNewsletter = NEWSLETTER_DOMAINS.some(domain =>
    fromLower.includes(domain)
  );

  if (isNewsletter) {
    return {
      summary: `뉴스레터: ${input.subject}`,
      actionItems: [],
      priority: 'reference',
      category: 'newsletter',
      emailType: 'newsletter',
      deadline: null,
      deadlineContext: null,
      confidence: 0.95,
      keywords: ['뉴스레터', '구독'],
      sentiment: 'neutral',
    };
  }

  // 스팸 키워드 카운트
  const spamScore = SPAM_KEYWORDS.reduce((score, keyword) => {
    if (subjectLower.includes(keyword.toLowerCase())) score += 2;
    if (bodyLower.includes(keyword.toLowerCase())) score += 1;
    return score;
  }, 0);

  // 스팸 점수가 높으면 프로모션으로 분류
  if (spamScore >= 4) {
    return {
      summary: `프로모션/광고: ${input.subject}`,
      actionItems: [],
      priority: 'reference',
      category: 'promotion',
      emailType: 'promotion',
      deadline: null,
      deadlineContext: null,
      confidence: 0.85,
      keywords: ['광고', '프로모션'],
      sentiment: 'neutral',
    };
  }

  return null; // AI 분석 필요
}

/**
 * AI 응답 파싱
 */
function parseAIResponse(response: string): EmailAnalysis {
  // JSON 추출 (마크다운 코드 블록 제거)
  let jsonStr = response.trim();

  // ```json ... ``` 형태 처리
  const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1];
  }

  // { 부터 } 까지 추출
  const startIdx = jsonStr.indexOf('{');
  const endIdx = jsonStr.lastIndexOf('}');
  if (startIdx !== -1 && endIdx !== -1) {
    jsonStr = jsonStr.substring(startIdx, endIdx + 1);
  }

  try {
    const parsed = JSON.parse(jsonStr);

    // 필수 필드 검증 및 기본값 설정
    return {
      summary: parsed.summary || '',
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
      priority: validatePriority(parsed.priority),
      category: validateCategory(parsed.category),
      emailType: validateEmailType(parsed.emailType),
      deadline: parsed.deadline || null,
      deadlineContext: parsed.deadlineContext || null,
      confidence: typeof parsed.confidence === 'number'
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0.7,
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
      sentiment: validateSentiment(parsed.sentiment),
    };
  } catch (parseError) {
    console.error('Failed to parse AI response:', parseError, response);
    throw new Error('Invalid AI response format');
  }
}

/**
 * AI 실패 시 기본 분석 결과
 */
function getDefaultAnalysis(input: AnalysisInput): EmailAnalysis {
  return {
    summary: input.subject,
    actionItems: [],
    priority: 'normal',
    category: 'other',
    emailType: 'work',
    deadline: null,
    deadlineContext: null,
    confidence: 0.5, // 낮은 신뢰도 (수동 검토 권장)
    keywords: [],
    sentiment: 'neutral',
  };
}

// 검증 헬퍼 함수들
function validatePriority(value: string): Priority {
  const valid: Priority[] = ['urgent', 'important', 'normal', 'reference'];
  return valid.includes(value as Priority) ? value as Priority : 'normal';
}

function validateCategory(value: string): Category {
  const valid: Category[] = ['meeting', 'report', 'review', 'approval', 'inquiry', 'newsletter', 'promotion', 'other'];
  return valid.includes(value as Category) ? value as Category : 'other';
}

function validateEmailType(value: string): EmailType {
  const valid: EmailType[] = ['work', 'spam', 'newsletter', 'promotion'];
  return valid.includes(value as EmailType) ? value as EmailType : 'work';
}

function validateSentiment(value: string): 'positive' | 'neutral' | 'negative' | 'urgent' {
  const valid = ['positive', 'neutral', 'negative', 'urgent'];
  return valid.includes(value) ? value as any : 'neutral';
}

/**
 * 신뢰도 체크
 * 설계 기준: 90% 미만이면 처리 안 함
 */
export function shouldProcess(analysis: EmailAnalysis): boolean {
  return analysis.confidence >= 0.9;
}

/**
 * 스팸 여부 체크
 */
export function isSpamOrPromotion(analysis: EmailAnalysis): boolean {
  return analysis.emailType === 'spam' ||
         analysis.emailType === 'promotion' ||
         analysis.emailType === 'newsletter';
}
