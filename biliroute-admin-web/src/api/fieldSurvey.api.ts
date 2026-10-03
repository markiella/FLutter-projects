import apiClient from './client';
import type { ApiResponse, Destination, FieldSurvey } from '../types';

export interface SurveyFilterParams {
  status?: string;
}

export interface ApproveSurveyResponse {
  survey: FieldSurvey;
  destination: Destination | null;
}

export const fieldSurveyApi = {
  getFieldSurveys: async (params?: SurveyFilterParams): Promise<FieldSurvey[]> => {
    const response = await apiClient.get<ApiResponse<FieldSurvey[]>>('/field-surveys', {
      params,
    });
    return response.data.data;
  },

  getFieldSurveyById: async (id: string): Promise<FieldSurvey> => {
    const response = await apiClient.get<ApiResponse<FieldSurvey>>(`/field-surveys/${id}`);
    return response.data.data;
  },

  createFieldSurvey: async (data: Partial<FieldSurvey>): Promise<FieldSurvey> => {
    const response = await apiClient.post<ApiResponse<FieldSurvey>>('/field-surveys', data);
    return response.data.data;
  },

  approveFieldSurvey: async (id: string, reviewNotes?: string): Promise<ApproveSurveyResponse> => {
    const response = await apiClient.patch<ApiResponse<ApproveSurveyResponse>>(`/field-surveys/${id}/approve`, {
      reviewNotes,
    });
    return response.data.data;
  },

  rejectFieldSurvey: async (id: string, reviewNotes?: string): Promise<FieldSurvey> => {
    const response = await apiClient.patch<ApiResponse<FieldSurvey>>(`/field-surveys/${id}/reject`, {
      reviewNotes,
    });
    return response.data.data;
  },
};
