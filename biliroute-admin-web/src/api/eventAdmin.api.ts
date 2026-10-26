import apiClient from './client';
import type { ApiResponse, LocalEvent } from '../types';

export interface EventFilterParams {
  isActive?: boolean;
  category?: string;
}

export const eventAdminApi = {
  getAllEventsAdmin: async (params?: EventFilterParams): Promise<LocalEvent[]> => {
    const response = await apiClient.get<ApiResponse<LocalEvent[]>>('/events/admin/all', {
      params,
    });
    return response.data.data;
  },

  createEvent: async (data: Partial<LocalEvent>): Promise<LocalEvent> => {
    const response = await apiClient.post<ApiResponse<LocalEvent>>('/events', data);
    return response.data.data;
  },

  updateEvent: async (id: string, data: Partial<LocalEvent>): Promise<LocalEvent> => {
    const response = await apiClient.patch<ApiResponse<LocalEvent>>(`/events/${id}`, data);
    return response.data.data;
  },

  deleteEvent: async (id: string): Promise<void> => {
    await apiClient.delete(`/events/${id}`);
  },
};
