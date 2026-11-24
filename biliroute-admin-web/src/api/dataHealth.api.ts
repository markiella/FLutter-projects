import apiClient from './client';
import type { ApiResponse } from '../types';

export type DataHealthSeverity = 'high' | 'medium' | 'low';

export type DataHealthItem = string | { text: string; action?: { label: string; path: string } };

export interface DataHealthCheck {
  id: string;
  severity: DataHealthSeverity;
  title: string;
  /** What the tourist sees because of it. */
  why: string;
  /** Where in this admin the problem is fixed. */
  fix: { label: string; path: string };
  status: 'ok' | 'attention';
  count: number;
  /** The first few examples; `more` is how many are not listed. An item may carry its own button (e.g. "Add fare"). */
  items: DataHealthItem[];
  more: number;
}

export interface DataHealth {
  generatedAt: string;
  summary: { checks: number; needAttention: number; ok: number; high: number; medium: number; low: number };
  checks: DataHealthCheck[];
}

export const dataHealthApi = {
  get: async (): Promise<DataHealth> => {
    const response = await apiClient.get<ApiResponse<DataHealth>>('/admin/data-health');
    return response.data.data;
  },
};
