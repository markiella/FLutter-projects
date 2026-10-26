import apiClient from './client';
import type { ApiResponse } from '../types';

export type UploadFolder = 'destinations' | 'events' | 'general';

export interface UploadedImage {
  url: string;
  publicId: string;
}

export const imageUploadApi = {
  /** Sends one image to the API, which stores it on Cloudinary and returns its permanent link. */
  upload: async (file: File, folder: UploadFolder = 'general'): Promise<UploadedImage> => {
    const form = new FormData();
    form.append('folder', folder);
    form.append('image', file);
    const response = await apiClient.post<ApiResponse<UploadedImage>>('/uploads/image', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.data;
  },
};
