import apiClient from './client';
import type { AlgorithmOsrm, AlgorithmParameters, AlgorithmSpeeds, ApiResponse } from '../types';

export interface UpdateAlgorithmParametersPayload {
  farThresholdM?: number;
  walkingRangeM?: number;
  maxRoadConnectorM?: number;
  roadsidePlaceM?: number;
  roadsideDetourM?: number;
  maxRoadOffsetM?: number;
  outsideBiliranM?: number;
  mapStopRadiusM?: number;
  transferBufferMinutes?: number;
  boatTransferBufferMinutes?: number;
  inTownRideMode?: 'Tricycle' | 'Multicab';
  composeSeaTrips?: boolean;
  candidateCount?: number;
  maxAccuracyM?: number;
  maxFixAgeSeconds?: number;
  speeds?: Partial<AlgorithmSpeeds>;
  osrm?: Partial<AlgorithmOsrm>;
  roadsideMessage?: string;
  roadsideTips?: string[];
  estimateNote?: string;
}

export const algorithmParametersApi = {
  get: async (): Promise<AlgorithmParameters> => {
    const response = await apiClient.get<ApiResponse<AlgorithmParameters>>('/admin/algorithm-parameters');
    return response.data.data;
  },

  update: async (payload: UpdateAlgorithmParametersPayload): Promise<AlgorithmParameters> => {
    const response = await apiClient.patch<ApiResponse<AlgorithmParameters>>('/admin/algorithm-parameters', payload);
    return response.data.data;
  },
};
