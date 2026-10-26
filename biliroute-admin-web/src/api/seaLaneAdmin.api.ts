import apiClient from './client';
import type { ApiResponse, SaveSeaLaneResult, SeaLaneLeg } from '../types';

export interface SaveSeaLanePayload {
  fromName: string;
  toName: string;
  /** null deletes the stored lane and clears the copies on the routes. */
  coordinates: [number, number][] | null;
  /** Also store the opposite direction's lane (this line, reversed). */
  mirrorReverse?: boolean;
}

export const seaLaneAdminApi = {
  getSeaLanes: async (): Promise<SeaLaneLeg[]> => {
    const response = await apiClient.get<ApiResponse<SeaLaneLeg[]>>('/routes/sea-lanes');
    return response.data.data;
  },

  /** Saves the lane once; the server writes it onto every route's boat step for the crossing. */
  saveSeaLane: async (payload: SaveSeaLanePayload): Promise<SaveSeaLaneResult> => {
    const response = await apiClient.put<ApiResponse<SaveSeaLaneResult>>('/routes/sea-lanes', payload);
    return response.data.data;
  },
};
