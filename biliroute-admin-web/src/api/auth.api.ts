import apiClient from './client';
import type { ApiResponse, User } from '../types';

export interface LoginCredentials {
  email: string;
  password?: string;
  passwordHash?: string;
}

export interface LoginResponseData {
  token: string;
  user: User;
}

export const authApi = {
  login: async (credentials: LoginCredentials): Promise<{ token: string; user: User }> => {
    const payload = {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password || credentials.passwordHash,
    };
    const response = await apiClient.post<ApiResponse<LoginResponseData>>('/auth/login', payload);
    return response.data.data;
  },

  getMe: async (): Promise<User> => {
    const response = await apiClient.get<ApiResponse<{ user: User }>>('/auth/me');
    return response.data.data.user;
  },

  // Role-agnostic on the backend (auth.controller.js#forgotPassword/resetPassword operate on any
  // User by email) — reused here for the admin forgot-password flow, same endpoints the
  // stakeholder portal already uses.
  forgotPassword: async (email: string): Promise<void> => {
    await apiClient.post('/auth/forgot-password', { email: email.trim().toLowerCase() });
  },

  resetPassword: async (email: string, otp: string, newPassword: string): Promise<void> => {
    await apiClient.post('/auth/reset-password', { email: email.trim().toLowerCase(), otp: otp.trim(), newPassword });
  },
};
