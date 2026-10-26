import apiClient from './client';
import type { ApiResponse, Review, ReviewStatus } from '../types';

export interface ReviewFilterParams {
  status?: ReviewStatus;
  destinationId?: string;
}

export const reviewAdminApi = {
  getAllReviewsAdmin: async (params?: ReviewFilterParams): Promise<Review[]> => {
    const response = await apiClient.get<ApiResponse<Review[]>>('/reviews/admin/all', {
      params,
    });
    return response.data.data;
  },

  hideReview: async (id: string): Promise<Review> => {
    const response = await apiClient.patch<ApiResponse<Review>>(`/reviews/${id}/hide`);
    return response.data.data;
  },

  unhideReview: async (id: string): Promise<Review> => {
    const response = await apiClient.patch<ApiResponse<Review>>(`/reviews/${id}/unhide`);
    return response.data.data;
  },
};
