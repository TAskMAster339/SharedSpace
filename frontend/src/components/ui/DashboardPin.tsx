import { useEffect, useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { PinnedFolder } from '../../api/dashboard';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../hooks/useToast';

export function DashboardPin({ id, close }: { id: string; close: () => void }) {
  const token = useAuthStore((s) => s.accessToken);
  const [pinned, setPinned] = useState<boolean>();
  useEffect(() => {
    if (!token) return;
    const c = new AbortController();
    setPinned(undefined);
    apiRequest<PinnedFolder[]>('/dashboard/pins', { token, signal: c.signal })
      .then((list) => {
        if (!c.signal.aborted) setPinned(list.some((p) => p.id === id));
      })
      .catch(() => {
        if (!c.signal.aborted) setPinned(false);
      });
    return () => c.abort();
  }, [token, id]);
  if (!token) return null;
  const Icon = pinned ? PinOff : Pin;
  return (
    <button
      type="button"
      disabled={pinned === undefined}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
        apiRequest('/dashboard/pins/' + id, { token, method: pinned ? 'DELETE' : 'PUT' })
          .then(() =>
            useToastStore
              .getState()
              .showToast(pinned ? 'Папка откреплена' : 'Папка закреплена на дашборде', 'success'),
          )
          .catch(() =>
            useToastStore.getState().showToast('Не удалось изменить закрепление', 'error'),
          );
      }}
      className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-theme-secondary hover:bg-theme-hover transition-colors group"
    >
      <Icon size={16} className="shrink-0 group-hover:text-brand" />
      {pinned ? 'Открепить от дашборда' : 'Закрепить на дашборде'}
    </button>
  );
}
