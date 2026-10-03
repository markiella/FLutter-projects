import apiClient from './client';
import type { ApiResponse, AuditLog } from '../types';

export interface AuditLogFilterParams {
  action?: string;
  entityType?: string;
  limit?: number;
  page?: number;
}

export interface AuditLogResponseData {
  logs: AuditLog[];
  total: number;
  page: number;
  pages: number;
}

export const auditLogApi = {
  getAuditLogs: async (params?: AuditLogFilterParams): Promise<ApiResponse<AuditLog[]>> => {
    const response = await apiClient.get<ApiResponse<AuditLog[]>>('/admin/audit-logs', {
      params,
    });
    return response.data;
  },
};
