import apiClient from './client';
import type { ApiResponse, User, DestinationSubmission, AccountStatus } from '../types';

export interface StakeholderFilterParams {
  accountStatus?: AccountStatus;
  hasAssignment?: 'true' | 'false';
}

export interface CreateStakeholderPayload {
  fullName: string;
  email: string;
  phoneNumber?: string;
}

export interface StakeholderDetail {
  user: User;
  submissions: DestinationSubmission[];
}

export const stakeholderApi = {
  getStakeholders: async (params?: StakeholderFilterParams): Promise<User[]> => {
    const response = await apiClient.get<ApiResponse<User[]>>('/admin/stakeholders', { params });
    return response.data.data;
  },

  getStakeholderById: async (id: string): Promise<StakeholderDetail> => {
    const response = await apiClient.get<ApiResponse<StakeholderDetail>>(`/admin/stakeholders/${id}`);
    return response.data.data;
  },

  createStakeholder: async (data: CreateStakeholderPayload): Promise<User> => {
    const response = await apiClient.post<ApiResponse<{ user: User }>>('/admin/stakeholders', data);
    return response.data.data.user;
  },

  assignDestination: async (id: string, destinationId: string): Promise<User> => {
    const response = await apiClient.patch<ApiResponse<{ user: User }>>(
      `/admin/stakeholders/${id}/assign-destination`,
      { destinationId }
    );
    return response.data.data.user;
  },

  revokeDestination: async (id: string): Promise<User> => {
    const response = await apiClient.patch<ApiResponse<{ user: User }>>(`/admin/stakeholders/${id}/revoke-destination`);
    return response.data.data.user;
  },

  suspendStakeholder: async (id: string): Promise<User> => {
    const response = await apiClient.patch<ApiResponse<{ user: User }>>(`/admin/stakeholders/${id}/suspend`);
    return response.data.data.user;
  },

  reactivateStakeholder: async (id: string): Promise<User> => {
    const response = await apiClient.patch<ApiResponse<{ user: User }>>(`/admin/stakeholders/${id}/reactivate`);
    return response.data.data.user;
  },
};
