import apiClient from './client';
import type { AdminAnalytics, AdminStats, ApiResponse, AuditLog } from '../types';

export const adminApi = {
  getAdminStats: async (): Promise<AdminStats> => {
    const response = await apiClient.get<ApiResponse<AdminStats>>('/admin/stats');
    return response.data.data;
  },

  getAdminAnalytics: async (): Promise<AdminAnalytics> => {
    const response = await apiClient.get<ApiResponse<AdminAnalytics>>('/admin/analytics');
    return response.data.data;
  },

  getRecentAuditLogs: async (limit: number = 5): Promise<AuditLog[]> => {
    const response = await apiClient.get<ApiResponse<AuditLog[]>>('/admin/audit-logs', {
      params: { limit },
    });
    return response.data.data;
  },
};
