import apiClient from './client';
import type { ApiResponse, Route } from '../types';

export interface RouteFilterParams {
  destinationId?: string;
  originName?: string;
}

export const routeAdminApi = {
  getRoutes: async (params?: RouteFilterParams): Promise<Route[]> => {
    const response = await apiClient.get<ApiResponse<Route[]>>('/routes', {
      params,
    });
    return response.data.data;
  },

  getRouteById: async (id: string): Promise<Route> => {
    const response = await apiClient.get<ApiResponse<Route>>(`/routes/${id}`);
    return response.data.data;
  },

  createRoute: async (data: Partial<Route>): Promise<Route> => {
    const response = await apiClient.post<ApiResponse<Route>>('/routes', data);
    return response.data.data;
  },

  updateRoute: async (id: string, data: Partial<Route>): Promise<Route> => {
    const response = await apiClient.patch<ApiResponse<Route>>(`/routes/${id}`, data);
    return response.data.data;
  },

  deactivateRoute: async (id: string): Promise<Route> => {
    const response = await apiClient.patch<ApiResponse<Route>>(`/routes/${id}/deactivate`);
    return response.data.data;
  },

  deleteRoute: async (id: string): Promise<void> => {
    await apiClient.delete(`/routes/${id}`);
  },
};
