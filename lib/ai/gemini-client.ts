import { GoogleGenerativeAI } from '@google/generative-ai';

let genAI: GoogleGenerativeAI | null = null;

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

  const result = await model.generateContent(prompt);
  const response = result.response;
  const text = response.text();

  return text;
}
