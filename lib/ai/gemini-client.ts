import { GoogleGenerativeAI } from '@google/generative-ai';

let genAI: GoogleGenerativeAI | null = null;

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 30000;

export function getGeminiClient(): GoogleGenerativeAI {
  if (!genAI) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not set');
    }
    genAI = new GoogleGenerativeAI(apiKey);
  }
  return genAI;
}

/**
 * timeout이 있는 Promise wrapper
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`Request timeout after ${ms}ms`)), ms)
    ),
  ]);
}

/**
 * 재시도 가능한 에러인지 확인
 */
function isRetryableError(error: unknown): boolean {
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return (
      message.includes('timeout') ||
      message.includes('rate limit') ||
      message.includes('429') ||
      message.includes('503') ||
      message.includes('network')
    );
  }
  return false;
}

/**
 * 지연 함수
 */
function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function generateContent(prompt: string): Promise<string> {
  const client = getGeminiClient();

  // gemini-2.5-flash-lite 사용 (비용 효율적, 2.5 세대)
  const model = client.getGenerativeModel({
    model: 'gemini-2.5-flash-lite',
    generationConfig: {
      temperature: 0.1, // 낮은 온도로 일관된 결과
      topP: 0.8,
      maxOutputTokens: 1024,
    },
  });

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await withTimeout(
        model.generateContent(prompt),
        REQUEST_TIMEOUT_MS
      );
      const response = result.response;
      const text = response.text();

      return text;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (attempt < MAX_RETRIES && isRetryableError(error)) {
        const delayMs = RETRY_DELAY_MS * attempt; // exponential backoff
        console.warn(`Gemini API attempt ${attempt} failed, retrying in ${delayMs}ms:`, lastError.message);
        await delay(delayMs);
      } else {
        break;
      }
    }
  }

  throw lastError || new Error('Gemini API call failed');
}
