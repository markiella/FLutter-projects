import apiClient from './client';
import type { ApiResponse, TransportSchedule } from '../types';

export interface ScheduleFilterParams {
  routeId?: string;
  providerId?: string;
}

export const scheduleAdminApi = {
  getSchedules: async (params?: ScheduleFilterParams): Promise<TransportSchedule[]> => {
    const response = await apiClient.get<ApiResponse<TransportSchedule[]>>('/schedules', {
      params,
    });
    return response.data.data;
  },

  createSchedule: async (data: Partial<TransportSchedule>): Promise<TransportSchedule> => {
    const response = await apiClient.post<ApiResponse<TransportSchedule>>('/schedules', data);
    return response.data.data;
  },

  updateSchedule: async (id: string, data: Partial<TransportSchedule>): Promise<TransportSchedule> => {
    const response = await apiClient.patch<ApiResponse<TransportSchedule>>(`/schedules/${id}`, data);
    return response.data.data;
  },

  deleteSchedule: async (id: string): Promise<void> => {
    await apiClient.delete(`/schedules/${id}`);
  },
};
