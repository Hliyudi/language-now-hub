import { useState, useEffect, useCallback, useRef, DependencyList } from 'react';

interface ApiState<T> {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refetch: () => void;
}

function sameDeps(left: DependencyList | null, right: DependencyList) {
  if (!left || left.length !== right.length) return false;
  return left.every((value, index) => Object.is(value, right[index]));
}

export function useApi<T>(
  fetcher: () => Promise<T>,
  deps: DependencyList = [],
): ApiState<T> {
  const [data, setData]       = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [tick, setTick]       = useState(0);
  const depsRef = useRef<DependencyList | null>(null);

  const refetch = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let cancelled = false;
    const depsChanged = !sameDeps(depsRef.current, deps);
    depsRef.current = deps;

    if (depsChanged) setData(null);
    setLoading(depsChanged || data === null);
    setRefreshing(!depsChanged && data !== null);
    setError(null);
    fetcher()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message ?? 'Error');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  const depsChangedInRender = depsRef.current !== null && !sameDeps(depsRef.current, deps);

  return {
    data: depsChangedInRender ? null : data,
    loading: depsChangedInRender ? true : loading,
    refreshing: depsChangedInRender ? false : refreshing,
    error: depsChangedInRender ? null : error,
    refetch,
  };
}
