import apiClient from './client';
import type { ApiResponse, NetworkCheck, NetworkJunction, NetworkLeg, NetworkPreview } from '../types';

export type LegPayload = Partial<Omit<NetworkLeg, '_id' | 'distanceMeters' | 'geometry'>> & {
  legId?: string;
  geometry?: { coordinates: [number, number][] };
};

export type JunctionPayload = Partial<Omit<NetworkJunction, '_id' | 'location'>> & {
  latitude?: number;
  longitude?: number;
};

export const networkAdminApi = {
  getLegs: async (params?: { kind?: string; q?: string }): Promise<NetworkLeg[]> => {
    const response = await apiClient.get<ApiResponse<NetworkLeg[]>>('/network/legs', { params });
    return response.data.data;
  },
  createLeg: async (data: LegPayload): Promise<NetworkLeg> => {
    const response = await apiClient.post<ApiResponse<NetworkLeg>>('/network/legs', data);
    return response.data.data;
  },
  updateLeg: async (id: string, data: LegPayload): Promise<NetworkLeg> => {
    const response = await apiClient.patch<ApiResponse<NetworkLeg>>(`/network/legs/${id}`, data);
    return response.data.data;
  },
  deleteLeg: async (id: string): Promise<void> => {
    await apiClient.delete(`/network/legs/${id}`);
  },

  getJunctions: async (params?: { kind?: string; q?: string }): Promise<NetworkJunction[]> => {
    const response = await apiClient.get<ApiResponse<NetworkJunction[]>>('/network/junctions', { params });
    return response.data.data;
  },
  createJunction: async (data: JunctionPayload): Promise<NetworkJunction> => {
    const response = await apiClient.post<ApiResponse<NetworkJunction>>('/network/junctions', data);
    return response.data.data;
  },
  updateJunction: async (id: string, data: JunctionPayload): Promise<NetworkJunction> => {
    const response = await apiClient.patch<ApiResponse<NetworkJunction>>(`/network/junctions/${id}`, data);
    return response.data.data;
  },
  deleteJunction: async (id: string): Promise<void> => {
    await apiClient.delete(`/network/junctions/${id}`);
  },

  /** What the logic composes for a starting point → destination trip, with the generated line. */
  preview: async (origin: string, destination: string, date?: string): Promise<NetworkPreview> => {
    const response = await apiClient.get<ApiResponse<NetworkPreview>>('/network/preview', { params: { origin, destination, date } });
    return response.data.data;
  },

  validate: async (): Promise<NetworkCheck> => {
    const response = await apiClient.get<ApiResponse<NetworkCheck>>('/network/validate');
    return response.data.data;
  },
  /** Loads the GeoJSON kit shipped with the server; only creates what is missing unless `overwrite`. */
  importKit: async (overwrite = false): Promise<unknown> => {
    const response = await apiClient.post<ApiResponse<unknown>>('/network/import', { overwrite });
    return response.data.data;
  },
};
