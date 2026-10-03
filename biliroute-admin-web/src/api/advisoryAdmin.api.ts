import apiClient from './client';
import type { Advisory, ApiResponse } from '../types';

export interface AdvisoryFilterParams {
  isActive?: boolean;
  severity?: string;
}

export const advisoryAdminApi = {
  getAllAdvisoriesAdmin: async (params?: AdvisoryFilterParams): Promise<Advisory[]> => {
    const response = await apiClient.get<ApiResponse<Advisory[]>>('/advisories/admin/all', {
      params,
    });
    return response.data.data;
  },

  getAdvisoryById: async (id: string): Promise<Advisory> => {
    const response = await apiClient.get<ApiResponse<Advisory>>(`/advisories/${id}`);
    return response.data.data;
  },

  createAdvisory: async (data: Partial<Advisory>): Promise<Advisory> => {
    const response = await apiClient.post<ApiResponse<Advisory>>('/advisories', data);
    return response.data.data;
  },

  updateAdvisory: async (id: string, data: Partial<Advisory>): Promise<Advisory> => {
    const response = await apiClient.patch<ApiResponse<Advisory>>(`/advisories/${id}`, data);
    return response.data.data;
  },

  deactivateAdvisory: async (id: string): Promise<Advisory> => {
    const response = await apiClient.patch<ApiResponse<Advisory>>(`/advisories/${id}/deactivate`);
    return response.data.data;
  },
};
