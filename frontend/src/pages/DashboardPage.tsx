import React, { useEffect, useState, useCallback } from 'react';
import { DashboardHome } from '../components/DashboardHome';
import { useAuth } from '../hooks/useAuth';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import { useDragDropStore } from '../store/dragDropStore';
import { getRecentFiles, FileMetadata } from '../api/files';
import { ShareLinkModal } from '../components/ui/ShareLinkModal';

import SEOHead from '../components/SEOHead';

const RECENT_FILES_LIMIT = 1;

const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [revision, bump] = useState(0);
  const sequence = React.useRef<symbol>();
  const accessToken = useAuthStore((state) => state.accessToken);
  const { personalStorageId } = useDirectoryStore();
  const { setOnUploadComplete } = useDragDropStore();

  const [shareCandidates, setShareCandidates] = useState<FileMetadata[]>([]);

  const [shareModalState, setShareModalState] = useState<{
    itemId: string;
    itemName: string;
  } | null>(null);

  const refreshDashboard = useCallback(async () => {
    if (!accessToken) return;
    const request = Symbol();
    sequence.current = request;
    bump((n) => n + 1);
    const recent = await getRecentFiles(accessToken, RECENT_FILES_LIMIT).catch(() => null);
    if (request === sequence.current) setShareCandidates(recent?.files ?? []);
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
  const first = shareCandidates[0];
  return (
    <div className="space-y-4 text-theme-primary">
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
        />
      )}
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
