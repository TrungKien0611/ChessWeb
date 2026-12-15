import axios from 'axios';
import { api } from './client';
import type { ApiResponse } from '../types';

export type MoveLabel = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export const LABELS: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export interface MoveEval {
  ply: number;
  san: string;
  color: 'white' | 'black';
  evalBefore: number; // centipawn, góc nhìn quân Trắng
  evalAfter: number;
  loss: number;
  label: MoveLabel;
  bestSan: string | null;
}

export interface SideSummary {
  accuracy: number | null;
  best: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface AnalysisResult {
  depth: number;
  evals: number[]; // evals[ply]: điểm sau `ply` nước (0 = thế ban đầu)
  moves: MoveEval[];
  white: SideSummary;
  black: SideSummary;
}

export interface AIFeedback {
  status: 'PENDING' | 'DONE' | 'FAILED';
  model?: string;
  summary?: string;
  keyMoments?: { ply: number; explanation: string; suggestion: string }[];
  tips?: string[];
}

export interface Analysis {
  status: 'NONE' | 'PENDING' | 'DONE' | 'FAILED';
  progress?: { done: number; total: number };
  error?: string;
  result?: AnalysisResult;
  ai?: AIFeedback | null;
  aiAvailable: boolean;
}

export const fetchAnalysis = async (gameId: number) => (await api.get<ApiResponse<Analysis>>(`/games/${gameId}/analysis`)).data.data!;

/** `limited`: đã hết lượt AI trong ngày (server trả 429 nhưng vẫn kèm phần Stockfish). */
export const requestAnalysis = async (gameId: number): Promise<{ data: Analysis; limited: boolean }> => {
  try {
    return { data: (await api.post<ApiResponse<Analysis>>(`/games/${gameId}/analysis`)).data.data!, limited: false };
  } catch (err) {
    if (axios.isAxiosError<ApiResponse<Analysis>>(err) && err.response?.status === 429 && err.response.data?.data) return { data: err.response.data.data, limited: true };
    throw err;
  }
};
