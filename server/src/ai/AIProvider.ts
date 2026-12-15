export interface AIResult {
  text: string; // văn bản trả về (JSON khi yêu cầu)
  tokens?: number;
}

/** Nhà cung cấp AI: chỉ cần một hàm sinh văn bản từ prompt. */
export interface AIProvider {
  readonly model: string;
  generate(prompt: string): Promise<AIResult>;
}
