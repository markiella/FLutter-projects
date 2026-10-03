import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './errors.ts';

export interface AsyncState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** Loads on mount / when `fn` identity changes; ignores results of superseded or unmounted calls. */
export function useAsync<T>(fn: () => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);

  const run = useCallback(() => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => { if (id === seq.current) setState({ data, error: null, loading: false }); },
      (e) => { if (id === seq.current) setState({ data: null, error: e instanceof ApiError ? e : new ApiError('Something went wrong.', 0), loading: false }); },
    );
  }, [fn]);

  useEffect(() => {
    const counter = seq;
    run();
    return () => { counter.current++; };
  }, [run]);
  return { ...state, reload: run };
}
