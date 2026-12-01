import React, { useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { Button } from './Button';

type CopySource =
  | { file_id: string }
  | { share_token: string; directory_id?: string; file_id?: string };

export const CopyToStorageButton: React.FC<{
  source: CopySource;
  password?: string;
}> = ({ source, password }) => {
  const token = useAuthStore((state) => state.accessToken);
  const showToast = useToastStore((state) => state.showToast);
  const pending = useRef(false);
  const [copying, setCopying] = useState(false);

  if (!token) return null;

  const save = async () => {
    if (pending.current) return;
    pending.current = true;
    setCopying(true);
    try {
      const result = await apiRequest<{ name: string }>('/files/copy', {
        method: 'POST',
        token,
        body: JSON.stringify(source),
        ...(password ? { headers: { 'X-SharedLink-Password': encodeURIComponent(password) } } : {}),
      });
      showToast(`«${result.name}» сохранён в корне личного хранилища`, 'success');
      void useAuthStore.getState().refreshUser();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось сохранить копию', 'error');
    } finally {
      pending.current = false;
      setCopying(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 border border-theme max-sm:size-11 max-sm:p-0"
      aria-label={copying ? 'Сохраняем копию' : 'Сохранить к себе'}
      title="Сохранить к себе"
      disabled={copying}
      onClick={save}
    >
      <Copy size={16} aria-hidden="true" />
      <span className="hidden sm:inline">{copying ? 'Сохраняем…' : 'Сохранить к себе'}</span>
    </Button>
  );
};
