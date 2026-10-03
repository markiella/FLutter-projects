import apiClient from './client';
import type { AdminStats, ApiResponse, AuditLog } from '../types';

export const adminApi = {
  getAdminStats: async (): Promise<AdminStats> => {
    const response = await apiClient.get<ApiResponse<AdminStats>>('/admin/stats');
    return response.data.data;
  },

  getRecentAuditLogs: async (limit: number = 5): Promise<AuditLog[]> => {
    const response = await apiClient.get<ApiResponse<AuditLog[]>>('/admin/audit-logs', {
      params: { limit },
    });
    return response.data.data;
  },
};
