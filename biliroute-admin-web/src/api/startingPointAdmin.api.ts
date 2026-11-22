import apiClient from './client';
import type { ApiResponse, StartingPoint, StartingPointType } from '../types';
import type { Island } from '../constants/islands';

export interface StartingPointPayload {
  name?: string;
  municipality?: string;
  type?: StartingPointType | null;
  island?: Island;
  geoJson?: { type: 'Point'; coordinates: [number, number] } | null;
  description?: string;
}

export interface StartingPointFilterParams {
  type?: string;
}

export const startingPointAdminApi = {
  getAllStartingPointsAdmin: async (params?: StartingPointFilterParams): Promise<StartingPoint[]> => {
    const response = await apiClient.get<ApiResponse<StartingPoint[]>>('/starting-points/admin/all', { params });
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
