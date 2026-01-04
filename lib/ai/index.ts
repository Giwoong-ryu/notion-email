// AI 모듈 공개 인터페이스
export { analyzeEmail, shouldProcess, isSpamOrPromotion } from './analyze-email';
export { getGeminiClient, generateContent } from './gemini-client';
export type {
  EmailAnalysis,
  AnalysisInput,
  EnrichedEmailData,
  Priority,
  Category,
  EmailType,
} from './types';
