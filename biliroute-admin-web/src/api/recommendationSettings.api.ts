import apiClient from './client';
import type { ApiResponse, RecommendationSettings, RecommendationWeights } from '../types';

export interface UpdateSettingsPayload {
  weights?: RecommendationWeights;
  description?: string;
  isActive?: boolean;
}

export const recommendationSettingsApi = {
  getRecommendationSettings: async (): Promise<RecommendationSettings[]> => {
    const response = await apiClient.get<ApiResponse<RecommendationSettings[]>>('/admin/recommendation-settings');
    return response.data.data;
  },

  updateRecommendationSettings: async (
    profileKey: string,
    payload: UpdateSettingsPayload
  ): Promise<RecommendationSettings> => {
    const response = await apiClient.patch<ApiResponse<RecommendationSettings>>(
      `/admin/recommendation-settings/${profileKey}`,
      payload
    );
    return response.data.data;
  },
};
