import apiClient from './client';
import type { AppNotification, ApiResponse, NotificationCategory, NotificationPage } from '../types';

export const NOTIFICATIONS_CHANGED_EVENT = 'biliroute:notifications-changed';
const announceChange = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));

export interface NotificationQuery {
  unread?: boolean;
  category?: NotificationCategory;
  page?: number;
  limit?: number;
}

export const notificationApi = {
  list: async (q: NotificationQuery = {}): Promise<NotificationPage> => {
    const params: Record<string, string | number> = {};
    if (q.unread) params.unread = 'true';
    if (q.category) params.category = q.category;
    if (q.page) params.page = q.page;
    if (q.limit) params.limit = q.limit;
    const r = await apiClient.get<{ data: AppNotification[]; total: number; page: number; limit: number; unreadCount: number }>('/notifications', { params });
    return { items: r.data.data, total: r.data.total, page: r.data.page, limit: r.data.limit, unreadCount: r.data.unreadCount };
  },

  unreadCount: async (): Promise<number> => {
    const r = await apiClient.get<ApiResponse<{ count: number }>>('/notifications/unread-count');
    return r.data.data.count;
  },

  markRead: async (id: string): Promise<AppNotification> => {
    const r = await apiClient.patch<ApiResponse<AppNotification>>(`/notifications/${id}/read`);
    announceChange();
    return r.data.data;
  },

  markAllRead: async (): Promise<number> => {
    const r = await apiClient.patch<ApiResponse<{ updated: number }>>('/notifications/read-all');
    announceChange();
    return r.data.data.updated;
  },
};
