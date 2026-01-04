// AI 분석 결과 타입 정의

export type Priority = 'urgent' | 'important' | 'normal' | 'reference';
export type Category = 'meeting' | 'report' | 'review' | 'approval' | 'inquiry' | 'newsletter' | 'promotion' | 'other';
export type EmailType = 'work' | 'spam' | 'newsletter' | 'promotion';

export interface EmailAnalysis {
  // 핵심 분석 결과
  summary: string;           // 3줄 요약
  actionItems: string[];     // 액션 아이템 목록

  // 분류
  priority: Priority;        // 중요도
  category: Category;        // 카테고리
  emailType: EmailType;      // 이메일 유형 (스팸 판별용)

  // 마감일
  deadline: string | null;   // ISO 날짜 (추출된 경우)
  deadlineContext: string | null; // 마감일 맥락 ("1월 15일까지 제출")

  // 신뢰도
  confidence: number;        // 0-1 사이 값

  // 메타데이터
  keywords: string[];        // 핵심 키워드
  sentiment: 'positive' | 'neutral' | 'negative' | 'urgent';
}

export interface AnalysisInput {
  subject: string;
  from: string;
  body: string;
  date: string;
  labels: string[];
}

// Notion 저장용 확장 데이터
export interface EnrichedEmailData {
  // 기본 정보
  subject: string;
  from: string;
  body: string;
  gmailId: string;
  date: string;
  labels: string[];
  gmailLink: string;

  // AI 분석 결과
  analysis: EmailAnalysis | null;
  analysisError?: string;
}
