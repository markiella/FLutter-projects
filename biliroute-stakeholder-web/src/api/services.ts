import type { AxiosInstance } from 'axios';
import type { AppNotification, Destination, NotificationPage, NotificationQuery, ProposedData, Submission, User } from '../types/index.ts';

// Exact endpoints (all verified in the Phase 4B audit). Factory form lets the integration script
// exercise the same code against a test server.
export function createServices(http: AxiosInstance) {
  return {
    login: async (email: string, password: string) => {
      const r = await http.post('/auth/login', { email, password });
      return r.data.data as { token: string; user: User };
    },
    // /auth/me wraps the user: { success, data: { user } } (login returns { token, user } directly).
    me: async () => (await http.get('/auth/me')).data.data.user as User,
    forgotPassword: async (email: string) => { await http.post('/auth/forgot-password', { email }); },
    resetPassword: async (email: string, otp: string, newPassword: string) => {
      await http.post('/auth/reset-password', { email, otp, newPassword });
    },
    myDestination: async () => (await http.get('/stakeholder/my-destination')).data.data as Destination,
    mySubmissions: async () => (await http.get('/stakeholder/my-submissions')).data.data as Submission[],
    // An edit MUST carry the assigned destination's _id (backend: 'destinationId is required for an edit submission').
    createSubmission: async (submissionType: 'create' | 'edit', proposedData: ProposedData, destinationId?: string) =>
      (await http.post('/stakeholder/submissions', destinationId ? { submissionType, destinationId, proposedData } : { submissionType, proposedData })).data.data as Submission,
    resubmit: async (id: string, proposedData: ProposedData) =>
      (await http.post(`/stakeholder/submissions/${id}/resubmit`, { proposedData })).data.data as Submission,
    // Notifications are always scoped to the authenticated user by the server.
    notifications: async (q: NotificationQuery = {}): Promise<NotificationPage> => {
      const params: Record<string, string | number> = {};
      if (q.unread) params.unread = 'true';
      if (q.category) params.category = q.category;
      if (q.page) params.page = q.page;
      if (q.limit) params.limit = q.limit;
      const r = (await http.get('/notifications', { params })).data;
      return { items: r.data as AppNotification[], total: r.total, page: r.page, limit: r.limit, unreadCount: r.unreadCount };
    },
    unreadCount: async () => (await http.get('/notifications/unread-count')).data.data.count as number,
    markRead: async (id: string) => (await http.patch(`/notifications/${id}/read`)).data.data as AppNotification,
    markAllRead: async () => (await http.patch('/notifications/read-all')).data.data.updated as number,
  };
}
