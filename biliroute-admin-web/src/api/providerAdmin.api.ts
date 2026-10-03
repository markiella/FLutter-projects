import apiClient from './client';
import type { ApiResponse, TransportProvider } from '../types';

export interface ProviderFilterParams {
  status?: string;
  type?: string;
}

export const providerAdminApi = {
  getAllProvidersAdmin: async (params?: ProviderFilterParams): Promise<TransportProvider[]> => {
    const response = await apiClient.get<ApiResponse<TransportProvider[]>>('/providers/admin/all', {
      params,
    });
    return response.data.data;
  },

  getProviderById: async (id: string): Promise<TransportProvider> => {
    const response = await apiClient.get<ApiResponse<TransportProvider>>(`/providers/${id}`);
    return response.data.data;
  },

  createProvider: async (data: Partial<TransportProvider>): Promise<TransportProvider> => {
    const response = await apiClient.post<ApiResponse<TransportProvider>>('/providers', data);
    return response.data.data;
  },

  updateProvider: async (id: string, data: Partial<TransportProvider>): Promise<TransportProvider> => {
    const response = await apiClient.patch<ApiResponse<TransportProvider>>(`/providers/${id}`, data);
    return response.data.data;
  },

  verifyProvider: async (id: string): Promise<TransportProvider> => {
    const response = await apiClient.patch<ApiResponse<TransportProvider>>(`/providers/${id}/verify`);
    return response.data.data;
  },
};
