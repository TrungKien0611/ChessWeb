import { env } from '../config/env';
import type { AIProvider, AIResult } from './AIProvider';

const TIMEOUT_MS = 30_000;
const DEFAULT_MODEL = 'gemini-2.0-flash';

/** Gọi REST API của Gemini bằng fetch (không dùng SDK). Khóa lấy từ GEMINI_API_KEY, không bao giờ ghi ra log. */
export class GeminiProvider implements AIProvider {
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model?: string,
  ) {
    this.model = model || DEFAULT_MODEL;
  }

  async generate(prompt: string): Promise<AIResult> {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Gemini trả lỗi HTTP ${res.status}`);
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { totalTokenCount?: number } };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new Error('Gemini không trả về nội dung');
    return { text, tokens: body.usageMetadata?.totalTokenCount };
  }
}

/** null khi AI bị tắt hoặc thiếu khóa. */
export const createProvider = (): AIProvider | null => (env.AI_ENABLED && env.GEMINI_API_KEY ? new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL) : null);
