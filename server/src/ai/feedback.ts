import { z } from 'zod';
import type { AnalysisResult } from '../analysis/analyzer';
import { prisma } from '../utils/prisma';
import type { AIProvider } from './AIProvider';

export const TEMPLATE_KEY = 'analysis_default';
const MAX_KEY_MOMENTS = 5;
const MAX_TIPS = 3;

/** Mẫu mặc định; nếu bảng prompt_templates có dòng key = 'analysis_default' thì dùng mẫu đó. `{{DATA}}` được thay bằng dữ liệu JSON. */
export const DEFAULT_TEMPLATE = `Bạn là huấn luyện viên cờ vua. Hãy nhận xét ván cờ dựa trên dữ liệu phân tích của Stockfish bên dưới.
Quy tắc bắt buộc:
- CHỈ dựa vào dữ liệu được cung cấp. Không bịa thêm nước đi, thế cờ hay điểm số không có trong dữ liệu.
- Chỉ nhắc tới các nước ở trường "worstMoves" (dùng đúng số "ply" và ký hiệu SAN đã cho).
- Gọi hai bên là "Trắng" và "Đen", không dùng tên riêng.
- Viết tiếng Việt, ngắn gọn, dễ hiểu.

Dữ liệu (JSON):
{{DATA}}

Chỉ trả về MỘT đối tượng JSON, không kèm chữ nào khác, đúng dạng:
{"summary": "2-3 câu tổng quan về ván cờ", "keyMoments": [{"ply": số, "explanation": "vì sao nước này sai", "suggestion": "nên đi gì thay thế"}], "tips": ["tối đa 3 lời khuyên ngắn"]}`;

export interface PromptData {
  result: string;
  totalMoves: number;
  accuracy: { white: number | null; black: number | null };
  worstMoves: { ply: number; san: string; side: string; betterMove: string | null; evalBefore: number; evalAfter: number }[];
}

/** Tóm tắt gọn gửi cho AI: tối đa 5 nước mất điểm nhiều nhất (từ mức "sai lầm" trở lên). Không có PGN, không có thông tin cá nhân. */
export const buildPromptData = (a: AnalysisResult, resultText: string): PromptData => ({
  result: resultText,
  totalMoves: a.moves.length,
  accuracy: { white: a.white.accuracy, black: a.black.accuracy },
  worstMoves: a.moves
    .filter((m) => m.loss > 80)
    .sort((x, y) => y.loss - x.loss)
    .slice(0, MAX_KEY_MOMENTS)
    .sort((x, y) => x.ply - y.ply)
    .map((m) => ({ ply: m.ply, san: m.san, side: m.color === 'white' ? 'Trắng' : 'Đen', betterMove: m.bestSan, evalBefore: m.evalBefore, evalAfter: m.evalAfter })),
});

const feedbackSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  keyMoments: z.array(z.object({ ply: z.number().int(), explanation: z.string().trim().min(1).max(500), suggestion: z.string().trim().max(500).default('') })).default([]),
  tips: z.array(z.string().trim().min(1).max(300)).default([]),
});
export interface AIFeedback {
  summary: string;
  keyMoments: { ply: number; explanation: string; suggestion: string }[];
  tips: string[];
}

const parseFeedback = (text: string, data: PromptData): AIFeedback => {
  const json = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const f = feedbackSchema.parse(JSON.parse(json));
  const allowed = new Set(data.worstMoves.map((m) => m.ply)); // không nhận nước AI tự bịa
  return { summary: f.summary, keyMoments: f.keyMoments.filter((k) => allowed.has(k.ply)).slice(0, MAX_KEY_MOMENTS), tips: f.tips.slice(0, MAX_TIPS) };
};

const loadTemplate = async (): Promise<string> => {
  try {
    const row = await prisma.prompt_templates.findUnique({ where: { key: TEMPLATE_KEY } });
    if (row?.template.includes('{{DATA}}')) return row.template;
  } catch {
    // không đọc được bảng: dùng mẫu mặc định
  }
  return DEFAULT_TEMPLATE;
};

/** Gọi AI và kiểm tra bằng Zod; lỗi (gọi hỏng hoặc JSON sai) thì thử lại 1 lần, vẫn lỗi thì ném lỗi. */
export async function generateFeedback(provider: AIProvider, data: PromptData): Promise<{ feedback: AIFeedback; tokens: number }> {
  const prompt = (await loadTemplate()).replace('{{DATA}}', JSON.stringify(data));
  let tokens = 0;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await provider.generate(prompt);
      tokens += r.tokens ?? 0;
      return { feedback: parseFeedback(r.text, data), tokens };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}
