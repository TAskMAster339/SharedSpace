import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { SearchedUser } from '../api/users';
import { getUserSharedDirectories, inviteToDirectory, InvitableDirectory } from '../api/sharing';
import { ApiError } from '../api/client';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { cn } from '../utils/cn';

export type InvitableUser = Pick<SearchedUser, 'id' | 'username' | 'first_name' | 'second_name'>;
export const InviteUserModal: React.FC<{ user: InvitableUser | null; onClose: () => void }> = ({
  user,
  onClose,
}) => {
  const accessToken = useAuthStore((s) => s.accessToken);
  const [directories, setDirectories] = useState<InvitableDirectory[]>([]);
  const [isLoadingDirectories, setIsLoadingDirectories] = useState(false);
  const [selectedDirectoryId, setSelectedDirectoryId] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState(false);

  useEffect(() => {
    if (!user || !accessToken) return;
    let active = true;
    setSelectedDirectoryId('');
    setInviteError('');
    setInviteSuccess(false);
    setIsLoadingDirectories(true);
    getUserSharedDirectories(accessToken, 3)
      .then((value) => {
        if (active) setDirectories(value);
      })
      .catch(() => {
        if (active) setDirectories([]);
      })
      .finally(() => {
        if (active) setIsLoadingDirectories(false);
      });
    return () => {
      active = false;
    };
  }, [user, accessToken]);
  const handleInvite = async () => {
    if (!accessToken || !user || !selectedDirectoryId) return;

    setIsInviting(true);
    setInviteError('');
    try {
      await inviteToDirectory(accessToken, selectedDirectoryId, user.username);
      setInviteSuccess(true);
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : 'Не удалось отправить приглашение.');
    } finally {
      setIsInviting(false);
    }
  };

  return (
    <Modal isOpen={!!user} onClose={onClose} title={`Пригласить ${user?.username ?? ''}`}>
      {inviteSuccess ? (
        <div className="text-center py-4">
          <div className="w-12 h-12 rounded-theme bg-brand-light flex items-center justify-center text-brand mx-auto mb-3">
            <Check size={24} />
          </div>
          <p className="text-sm text-theme-primary font-medium">Приглашение отправлено</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-theme-muted">Выберите общую директорию для приглашения:</p>

          {isLoadingDirectories ? (
            <p className="text-sm text-theme-muted text-center py-4">Загрузка...</p>
          ) : directories.length === 0 ? (
            <p className="text-sm text-theme-muted text-center py-4">
              Нет директорий, в которые вы можете приглашать.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {directories.map((dir) => {
                const isSelected = selectedDirectoryId === dir.id;
                return (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => setSelectedDirectoryId(dir.id)}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 text-left px-4 py-2.5 rounded-theme border-2 transition-colors text-sm',
                      isSelected
                        ? 'border-brand bg-brand text-theme-on-brand font-medium'
                        : 'border-theme-hover bg-theme-tertiary text-theme-secondary hover:border-brand/50',
                    )}
                  >
                    <span className="truncate">{dir.name}</span>
                    {isSelected && <Check size={16} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {inviteError && <p className="text-danger text-sm">{inviteError}</p>}

          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Отмена
            </Button>
            <Button
              className="flex-1"
              disabled={!selectedDirectoryId || isInviting}
              onClick={handleInvite}
            >
              {isInviting ? 'Отправка...' : 'Отправить приглашение'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
