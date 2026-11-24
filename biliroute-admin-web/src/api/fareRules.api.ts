import apiClient from './client';
import type { ApiResponse } from '../types';
import type { FareKind } from '../constants/fares';

export type FarePlaceKind = 'startingPoint' | 'town' | 'destination';

/** One end of a fare: a starting point or destination (by id) or a town (by name). */
export interface FarePlace {
  kind: FarePlaceKind;
  refId?: string | null;
  name: string;
}

export interface FareRule {
  _id: string;
  from: FarePlace;
  to: FarePlace;
  mode: string;
  farePerHead: number | null;
  farePerTrip: number | null;
  maxPassengers: number | null;
  negotiable: boolean;
  appliesReverse: boolean;
  kind: FareKind;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface FareRulePayload {
  from: { kind: FarePlaceKind; refId?: string; name?: string };
  to: { kind: FarePlaceKind; refId?: string; name?: string };
  mode: string;
  farePerHead: number | null;
  farePerTrip: number | null;
  maxPassengers: number | null;
  negotiable: boolean;
  appliesReverse: boolean;
  kind: FareKind;
  source: string;
  /** Save even though another rule already prices this ride (B-47). */
  allowDuplicate?: boolean;
}

/** The API's answer when a rule would duplicate another (409): the rules it duplicates. */
export interface DuplicateFareRuleError extends Error {
  status: 409;
  data: { code: 'DUPLICATE_FARE_RULE'; message: string; duplicates: FareRule[] };
}

export const isDuplicateError = (e: unknown): e is DuplicateFareRuleError =>
  e instanceof Error && (e as { status?: number }).status === 409 &&
  (e as { data?: { code?: string } }).data?.code === 'DUPLICATE_FARE_RULE';

export interface FareImportRow {
  line: number;
  from: string;
  to: string;
  mode: string;
  farePerHead: string;
  farePerTrip: string;
  action: 'create' | 'update' | 'unchanged' | 'skip';
  error?: string;
  changes?: string[];
  existingId?: string;
}

export interface FareImportPlan {
  rows: FareImportRow[];
  summary: { rows: number; create: number; update: number; unchanged: number; skip: number };
  importId?: string;
}

export interface FareImportRecord {
  _id: string;
  fileName: string;
  createdAt: string;
  createdBy?: string;
  created: number;
  updated: number;
  skipped: number;
  undoneAt: string | null;
}

export const fareRulesApi = {
  list: async (params?: { q?: string; town?: string; mode?: string }): Promise<FareRule[]> => {
    const response = await apiClient.get<ApiResponse<FareRule[]>>('/admin/fare-rules', { params });
    return response.data.data;
  },

  get: async (id: string): Promise<FareRule> => {
    const response = await apiClient.get<ApiResponse<FareRule>>(`/admin/fare-rules/${id}`);
    return response.data.data;
  },

  /** A duplicate is answered with 409 (see isDuplicateError); the form shows it, so no error toast. */
  create: async (data: FareRulePayload): Promise<FareRule> => {
    const response = await apiClient.post<ApiResponse<FareRule>>('/admin/fare-rules', data, { silent: true });
    return response.data.data;
  },

  update: async (id: string, data: FareRulePayload): Promise<FareRule> => {
    const response = await apiClient.patch<ApiResponse<FareRule>>(`/admin/fare-rules/${id}`, data, { silent: true });
    return response.data.data;
  },

  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/admin/fare-rules/${id}`);
  },

  /** dryRun: true plans the file and saves nothing; false applies it. */
  importCsv: async (csv: string, fileName: string, dryRun: boolean): Promise<FareImportPlan> => {
    const response = await apiClient.post<ApiResponse<FareImportPlan>>(
      '/admin/fare-rules/import',
      { csv, fileName, dryRun },
      { silent: dryRun, timeout: 60000 },
    );
    return response.data.data;
  },

  listImports: async (): Promise<FareImportRecord[]> => {
    const response = await apiClient.get<ApiResponse<FareImportRecord[]>>('/admin/fare-rules/imports');
    return response.data.data;
  },

  undoImport: async (id: string): Promise<{ removed: number; restored: number }> => {
    const response = await apiClient.post<ApiResponse<{ removed: number; restored: number }>>(`/admin/fare-rules/imports/${id}/undo`);
    return response.data.data;
  },
};
