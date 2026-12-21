import { useEffect, useState } from 'react';
import { apiRequest } from './client';

export interface Plans {
  monthly_price: number;
  storage_gb: number;
  shared_dirs_quota: number;
  share_links_quota: number;
}
export interface Subscription {
  role: 'common' | 'premium' | 'admin';
  expires_at: string | null;
  used_bytes: number;
  quota_bytes: number;
  history?: {
    kind: 'grant' | 'extend' | 'expire' | 'revoke';
    created_at: string;
    expires_at: string;
  }[];
}

export function rubles(price: number) {
  return new Intl.NumberFormat('ru-RU').format(price).replace('-', '−') + ' ₽';
}

export function usePlanData<T>(path: string, token?: string | null) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    token?: string | null;
    path: string;
    data?: T;
    failed?: boolean;
  }>();
  useEffect(() => {
    if (token === null) return;
    const update = () => setRevision((value) => value + 1);
    window.addEventListener('subscription-change', update);
    window.addEventListener('focus', update);
    const timer =
      path === '/plans'
        ? window.setInterval(() => {
            if (!document.hidden) update();
          }, 60000)
        : undefined;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest<T>(path, { signal, token })
      .then((data) => {
        if (!signal.aborted) setResult({ data, token, path });
      })
      .catch(() => {
        if (!signal.aborted) setResult({ failed: true, token, path });
      });
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('subscription-change', update);
    };
  }, [path, token, revision]);
  const current = result && result.path === path && result.token === token ? result : undefined;
  return { data: current?.data, failed: current?.failed, retry: () => setRevision((v) => v + 1) };
}
