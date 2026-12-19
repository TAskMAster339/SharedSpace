import React, { useEffect, useState, useCallback } from 'react';
import { DashboardHome } from '../components/DashboardHome';
import { useAuth } from '../hooks/useAuth';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import { useDragDropStore } from '../store/dragDropStore';
import { getRecentFiles, FileMetadata } from '../api/files';
import { getSharedWithMe, SharedDirectory, inviteToDirectory } from '../api/sharing';
import { ApiError } from '../api/client';
import { Modal } from '../components/ui/Modal';
import { ShareLinkModal } from '../components/ui/ShareLinkModal';

import { useToastStore } from '../hooks/useToast';
import SEOHead from '../components/SEOHead';

const RECENT_FILES_LIMIT = 1;
const SHARED_DIRECTORIES_LIMIT = 5;

const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [revision, bump] = useState(0);
  const sequence = React.useRef<symbol>();
  const accessToken = useAuthStore((state) => state.accessToken);
  const { personalStorageId } = useDirectoryStore();
  const { setOnUploadComplete } = useDragDropStore();

  const [shareCandidates, setShareCandidates] = useState<FileMetadata[]>([]);
  const [sharedDirectories, setSharedDirectories] = useState<SharedDirectory[]>([]);
  const showToast = useToastStore((s) => s.showToast);

  const [shareModalState, setShareModalState] = useState<{
    itemId: string;
    itemName: string;
  } | null>(null);

  const [inviteDir, setInviteDir] = useState<{ id: string; name: string } | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const handleInvite = async () => {
    if (!accessToken || !inviteDir || !inviteUsername.trim()) return;
    setIsInviting(true);
    setInviteError('');
    try {
      await inviteToDirectory(accessToken, inviteDir.id, inviteUsername.trim());
      showToast(`Приглашение отправлено: ${inviteUsername.trim()}`, 'success');
      setInviteDir(null);
      setInviteUsername('');
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : 'Не удалось отправить приглашение.');
    } finally {
      setIsInviting(false);
    }
  };

  const refreshDashboard = useCallback(async () => {
    if (!accessToken) return;
    const request = Symbol();
    sequence.current = request;
    bump((n) => n + 1);
    const [recent, shared] = await Promise.allSettled([
      getRecentFiles(accessToken, RECENT_FILES_LIMIT),
      getSharedWithMe(accessToken, SHARED_DIRECTORIES_LIMIT),
    ]);
    if (request !== sequence.current) return;
    const files = recent.status === 'fulfilled' ? recent.value.files : [];
    setShareCandidates(files);
    setSharedDirectories(shared.status === 'fulfilled' ? shared.value : []);
  }, [accessToken]);
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refreshDashboard(), 180);
    };
    void refreshDashboard();
    setOnUploadComplete(refresh);
    window.addEventListener('directory-sync', refresh);
    window.addEventListener('invitations', refresh);
    return () => {
      sequence.current = undefined;
      window.clearTimeout(timer);
      setOnUploadComplete(null);
      window.removeEventListener('directory-sync', refresh);
      window.removeEventListener('invitations', refresh);
    };
  }, [refreshDashboard, setOnUploadComplete]);
  const own = sharedDirectories.find((d) => d.owner_id === user?.id || d.role === 'admin');
  const first = shareCandidates[0];
  return (
    <div className="space-y-5 text-theme-primary">
      <SEOHead
        title="Дашборд"
        description="Продолжение работы, совместные сеансы и использование хранилища."
      />
      {accessToken && (
        <DashboardHome
          key={user?.id}
          token={accessToken}
          root={personalStorageId}
          revision={revision}
          refresh={() => void refreshDashboard()}
          share={
            first
              ? () => setShareModalState({ itemId: first.id, itemName: first.filename })
              : undefined
          }
          invite={
            own
              ? () => {
                  setInviteUsername('');
                  setInviteError('');
                  setInviteDir({ id: own.id, name: own.name });
                }
              : undefined
          }
        />
      )}
      <Modal
        isOpen={inviteDir !== null}
        onClose={() => !isInviting && setInviteDir(null)}
        title={inviteDir ? `Пригласить в «${inviteDir.name}»` : ''}
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-theme-secondary mb-1.5 block">
              Имя пользователя
            </label>
            <input
              type="text"
              value={inviteUsername}
              onChange={(e) => setInviteUsername(e.target.value)}
              placeholder="Введите username..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleInvite();
              }}
              className="w-full px-3 py-2.5 rounded-theme border-2 border-theme-hover bg-theme-tertiary text-theme-primary placeholder:text-theme-muted outline-none focus:border-brand transition-colors text-sm"
            />
          </div>

          <p className="text-xs text-theme-muted">
            Пользователь будет приглашён с ролью «Просмотр». Изменить роль можно после того, как он
            примет приглашение.
          </p>

          {inviteError && <p className="text-danger text-sm">{inviteError}</p>}

          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setInviteDir(null)}
              disabled={isInviting}
              className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-theme bg-theme-secondary text-theme-secondary hover:text-theme-primary hover:bg-theme-hover rounded-theme transition-colors text-sm font-medium disabled:opacity-50"
            >
              Отмена
            </button>
            <button
              onClick={handleInvite}
              disabled={!inviteUsername.trim() || isInviting}
              className="flex-1 inline-flex items-center justify-center px-4 py-2 bg-brand text-theme-on-brand hover:bg-brand-hover rounded-theme transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isInviting ? 'Отправка...' : 'Пригласить'}
            </button>
          </div>
        </div>
      </Modal>
      {shareModalState && accessToken && (
        <ShareLinkModal
          isOpen={true}
          onClose={() => setShareModalState(null)}
          itemId={shareModalState.itemId}
          itemName={shareModalState.itemName}
          itemType="file"
          accessToken={accessToken}
          onLinksChanged={() => {
            bump((n) => n + 1);
          }}
        />
      )}
    </div>
  );
};

export default DashboardPage;
