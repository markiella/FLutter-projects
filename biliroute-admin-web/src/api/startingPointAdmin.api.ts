import apiClient from './client';
import type { ApiResponse, StartingPoint } from '../types';

export interface StartingPointPayload {
  name?: string;
  municipality?: string;
  geoJson?: { type: 'Point'; coordinates: [number, number] } | null;
  description?: string;
}

export const startingPointAdminApi = {
  getAllStartingPointsAdmin: async (): Promise<StartingPoint[]> => {
    const response = await apiClient.get<ApiResponse<StartingPoint[]>>('/starting-points/admin/all');
    return response.data.data;
  },

  createStartingPoint: async (data: StartingPointPayload): Promise<StartingPoint> => {
    const response = await apiClient.post<ApiResponse<StartingPoint>>('/starting-points', data);
    return response.data.data;
  },

  updateStartingPoint: async (id: string, data: StartingPointPayload): Promise<StartingPoint> => {
    const response = await apiClient.patch<ApiResponse<StartingPoint>>(`/starting-points/${id}`, data);
    return response.data.data;
  },

  toggleStartingPoint: async (id: string): Promise<StartingPoint> => {
    const response = await apiClient.patch<ApiResponse<StartingPoint>>(`/starting-points/${id}/deactivate`);
    return response.data.data;
  },
};
