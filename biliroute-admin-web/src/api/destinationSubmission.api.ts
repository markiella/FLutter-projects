import apiClient from './client';
import type { ApiResponse, Destination, DestinationSubmission, DestinationSubmissionStatus, DestinationSubmissionType } from '../types';

export interface SubmissionFilterParams {
  status?: DestinationSubmissionStatus;
  submissionType?: DestinationSubmissionType;
}

export interface ApproveSubmissionResponse {
  submission: DestinationSubmission;
  destination: Destination;
}

export const destinationSubmissionApi = {
  getSubmissions: async (params?: SubmissionFilterParams): Promise<DestinationSubmission[]> => {
    const response = await apiClient.get<ApiResponse<DestinationSubmission[]>>('/admin/destination-submissions', {
      params,
    });
    return response.data.data;
  },

  getSubmissionById: async (id: string): Promise<DestinationSubmission> => {
    const response = await apiClient.get<ApiResponse<DestinationSubmission>>(`/admin/destination-submissions/${id}`);
    return response.data.data;
  },

  approveSubmission: async (id: string, reviewNotes?: string): Promise<ApproveSubmissionResponse> => {
    const response = await apiClient.patch<ApiResponse<ApproveSubmissionResponse>>(
      `/admin/destination-submissions/${id}/approve`,
      { reviewNotes }
    );
    return response.data.data;
  },

  rejectSubmission: async (id: string, reviewNotes: string): Promise<DestinationSubmission> => {
    const response = await apiClient.patch<ApiResponse<DestinationSubmission>>(
      `/admin/destination-submissions/${id}/reject`,
      { reviewNotes }
    );
    return response.data.data;
  },
};
