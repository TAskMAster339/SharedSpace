import { useCallback, useEffect, useRef, useState } from 'react';
import { globalSearch, parseSearch, SearchKind, SearchResponse } from '../api/search';
import { useAuthStore } from '../store/authStore';

export function useGlobalSearch(query: string, limit = 20, delay = 300) {
  const token = useAuthStore((s) => s.accessToken);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [moreErrors, setMoreErrors] = useState<Partial<Record<SearchKind, string>>>({});
  const [loadingMore, setLoadingMore] = useState<Partial<Record<SearchKind, boolean>>>({});
  const [attempt, setAttempt] = useState(0);
  const version = useRef(0);
  const busy = useRef(new Set<SearchKind>());
  const controllers = useRef(new Set<AbortController>());
  const parsed = parseSearch(query);
  const length = Array.from(parsed.text).length;
  const ready = length >= 2 && length <= 128;

  useEffect(() => {
    const current = ++version.current;
    busy.current.clear();
    setData(null);
    setMoreErrors({});
    setLoadingMore({});
    setError('');
    if (!token || !ready) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const activeControllers = controllers.current;
    activeControllers.add(controller);
    const timer = setTimeout(() => {
      globalSearch(token, query, { limit }, controller.signal)
        .then((response) => {
          if (current === version.current && !controller.signal.aborted) setData(response);
        })
        .catch(() => {
          if (current === version.current && !controller.signal.aborted)
            setError('Не удалось выполнить поиск. Попробуйте ещё раз.');
        })
        .finally(() => {
          if (current === version.current && !controller.signal.aborted) setLoading(false);
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      activeControllers.forEach((request) => request.abort());
      activeControllers.clear();
    };
  }, [token, query, ready, limit, delay, attempt]);

  const loadMore = useCallback(
    async (kind: SearchKind) => {
      const cursor = data?.[kind].next_cursor;
      if (!token || !cursor || loading || busy.current.has(kind)) return;
      const current = version.current;
      busy.current.add(kind);
      setLoadingMore((state) => ({ ...state, [kind]: true }));
      setMoreErrors((state) => ({ ...state, [kind]: '' }));
      const controller = new AbortController();
      controllers.current.add(controller);
      try {
        const response = await globalSearch(
          token,
          query,
          { type: kind, limit, [`${kind}_cursor`]: cursor },
          controller.signal,
        );
        if (current !== version.current || controller.signal.aborted) return;
        setData((state) =>
          state
            ? {
                ...state,
                [kind]: {
                  ...response[kind],
                  items: [
                    ...state[kind].items,
                    ...response[kind].items.filter(
                      (item) => !state[kind].items.some((old) => old.id === item.id),
                    ),
                  ],
                },
              }
            : state,
        );
      } catch {
        if (current === version.current && !controller.signal.aborted)
          setMoreErrors((state) => ({
            ...state,
            [kind]: 'Не удалось загрузить следующую страницу.',
          }));
      } finally {
        controllers.current.delete(controller);
        if (current === version.current && !controller.signal.aborted) {
          busy.current.delete(kind);
          setLoadingMore((state) => ({ ...state, [kind]: false }));
        }
      }
    },
    [data, token, loading, query, limit],
  );
  return {
    data,
    loading,
    error,
    ready,
    loadingMore,
    moreErrors,
    loadMore,
    retry: () => setAttempt((value) => value + 1),
  };
}
