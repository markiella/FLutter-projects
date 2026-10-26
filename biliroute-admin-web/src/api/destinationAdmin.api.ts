import apiClient from './client';
import type { ApiResponse, Destination } from '../types';

export interface DestinationFilterParams {
  status?: string;
  verification?: string;
  listingType?: string;
}

export const destinationAdminApi = {
  getAllDestinations: async (params?: DestinationFilterParams): Promise<Destination[]> => {
    const response = await apiClient.get<ApiResponse<Destination[]>>('/destinations/admin/all', {
      params,
    });
    return response.data.data;
  },

  getDestinationBySlug: async (slug: string): Promise<Destination> => {
    const response = await apiClient.get<ApiResponse<Destination>>(`/destinations/${slug}`);
    return response.data.data;
  },

  createDestination: async (data: Partial<Destination>): Promise<Destination> => {
    const response = await apiClient.post<ApiResponse<Destination>>('/destinations', data);
    return response.data.data;
  },

  updateDestination: async (id: string, data: Partial<Destination>): Promise<Destination> => {
    const response = await apiClient.patch<ApiResponse<Destination>>(`/destinations/${id}`, data);
    return response.data.data;
  },

  publishDestination: async (id: string): Promise<Destination> => {
    const response = await apiClient.patch<ApiResponse<Destination>>(`/destinations/${id}/publish`);
    return response.data.data;
  },

  archiveDestination: async (id: string): Promise<Destination> => {
    const response = await apiClient.patch<ApiResponse<Destination>>(`/destinations/${id}/archive`);
    return response.data.data;
  },

  deleteDestination: async (id: string): Promise<void> => {
    await apiClient.delete(`/destinations/${id}`);
  },
};
