import apiClient from './client';
import type {
  ApiResponse,
  ContentPage,
  ContentPageSlug,
  EmergencyContact,
  FaqItem,
  TravelGateway,
  IssueReport,
  IssueReportStatus,
} from '../types';

// Admin API for everything the tourist app's Profile tab shows. The tourist app reads these same
// collections through the public /support endpoints — there is no copy of this content anywhere
// else, so what is saved here is exactly what tourists see.
export const supportAdminApi = {
  // Emergency contacts
  listEmergencyContacts: async (): Promise<EmergencyContact[]> =>
    (await apiClient.get<ApiResponse<EmergencyContact[]>>('/support/admin/emergency-contacts')).data.data,
  createEmergencyContact: async (data: Partial<EmergencyContact>): Promise<EmergencyContact> =>
    (await apiClient.post<ApiResponse<EmergencyContact>>('/support/admin/emergency-contacts', data)).data.data,
  updateEmergencyContact: async (id: string, data: Partial<EmergencyContact>): Promise<EmergencyContact> =>
    (await apiClient.patch<ApiResponse<EmergencyContact>>(`/support/admin/emergency-contacts/${id}`, data)).data.data,
  deleteEmergencyContact: async (id: string): Promise<void> => {
    await apiClient.delete(`/support/admin/emergency-contacts/${id}`);
  },

  // FAQ
  listFaqs: async (): Promise<FaqItem[]> =>
    (await apiClient.get<ApiResponse<FaqItem[]>>('/support/admin/faqs')).data.data,
  createFaq: async (data: Partial<FaqItem>): Promise<FaqItem> =>
    (await apiClient.post<ApiResponse<FaqItem>>('/support/admin/faqs', data)).data.data,
  updateFaq: async (id: string, data: Partial<FaqItem>): Promise<FaqItem> =>
    (await apiClient.patch<ApiResponse<FaqItem>>(`/support/admin/faqs/${id}`, data)).data.data,
  deleteFaq: async (id: string): Promise<void> => {
    await apiClient.delete(`/support/admin/faqs/${id}`);
  },

  // Getting to Biliran guides
  listGateways: async (): Promise<TravelGateway[]> =>
    (await apiClient.get<ApiResponse<TravelGateway[]>>('/support/admin/gateways')).data.data,
  createGateway: async (data: Partial<TravelGateway>): Promise<TravelGateway> =>
    (await apiClient.post<ApiResponse<TravelGateway>>('/support/admin/gateways', data)).data.data,
  updateGateway: async (id: string, data: Partial<TravelGateway>): Promise<TravelGateway> =>
    (await apiClient.patch<ApiResponse<TravelGateway>>(`/support/admin/gateways/${id}`, data)).data.data,
  deleteGateway: async (id: string): Promise<void> => {
    await apiClient.delete(`/support/admin/gateways/${id}`);
  },

  // Content pages (privacy / terms / about / credits / contact)
  listContentPages: async (): Promise<ContentPage[]> =>
    (await apiClient.get<ApiResponse<ContentPage[]>>('/support/admin/content')).data.data,
  saveContentPage: async (
    slug: ContentPageSlug,
    data: Pick<ContentPage, 'title' | 'body' | 'meta' | 'isPublished'>,
  ): Promise<ContentPage> =>
    (await apiClient.put<ApiResponse<ContentPage>>(`/support/admin/content/${slug}`, data)).data.data,

  // Issue reports from tourists
  listReports: async (status?: IssueReportStatus): Promise<IssueReport[]> =>
    (await apiClient.get<ApiResponse<IssueReport[]>>('/support/admin/reports', { params: status ? { status } : undefined })).data.data,
  updateReport: async (id: string, data: { status?: IssueReportStatus; adminNote?: string }): Promise<IssueReport> =>
    (await apiClient.patch<ApiResponse<IssueReport>>(`/support/admin/reports/${id}`, data)).data.data,
};
