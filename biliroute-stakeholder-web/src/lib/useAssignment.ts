import { useCallback } from 'react';
import { services } from '../api/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { ApiError } from './errors.ts';
import { useAsync, type AsyncState } from './useAsync.ts';
import type { Destination } from '../types/index.ts';

export type Assignment =
  | { kind: 'unassigned' }
  /** The account points at a destination that no longer exists (deleted by an admin). */
  | { kind: 'dangling' }
  | { kind: 'assigned'; destination: Destination };

/** Fresh assignment state from the server (never trusts the cached user). */
export function useAssignment(): AsyncState<Assignment> {
  const { refreshUser } = useAuth();
  const load = useCallback(async (): Promise<Assignment> => {
    const me = await refreshUser();
    if (!me.assignedDestinationId) return { kind: 'unassigned' };
    try {
      return { kind: 'assigned', destination: await services.myDestination() };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { kind: 'dangling' };
      throw e;
    }
  }, [refreshUser]);
  return useAsync(load);
}
