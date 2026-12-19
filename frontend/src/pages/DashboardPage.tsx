import React, { useEffect, useState, useCallback } from 'react';
import { DashboardHome } from '../components/DashboardHome';
import { UserPlus, Pencil } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import { useDragDropStore } from '../store/dragDropStore';
import { useFavorites } from '../hooks/useFavorites';
import { useFavoritesStore } from '../store/favoritesStore';
import { getRecentFiles, FileMetadata, getFileContentUrl, renameFile } from '../api/files';
import { getSharedWithMe, SharedDirectory, inviteToDirectory } from '../api/sharing';
import { renameDirectory } from '../api/directories';
import { ApiError } from '../api/client';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { ItemPropertiesAction } from '../components/ui/ItemProperties';
import { ContextMenu } from '../components/ui/ContextMenu';
import { Modal } from '../components/ui/Modal';
import { FileItem } from '../components/ui/FileItem';
import { DirectoryItem } from '../components/ui/DirectoryItem';
import { ConvertModal } from '../components/ui/ConvertModal';
import { useOnFileConverted } from '../hooks/useFileConversion';
import { RenameModal } from '../components/ui/RenameModal';
import { ShareLinkModal } from '../components/ui/ShareLinkModal';

import { Link as UILink } from '../components/ui/Link';
import { useToastStore } from '../hooks/useToast';
import SEOHead from '../components/SEOHead';
import { formatFileSize, formatDate } from '../utils/format';
import { resolveFileIconType } from '../utils/fileType';

const RECENT_FILES_LIMIT = 5;
const FAVORITES_LIMIT = 3;
const SHARED_DIRECTORIES_LIMIT = 5;

const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [revision, bump] = useState(0);
  const sequence = React.useRef<symbol>();
  const accessToken = useAuthStore((state) => state.accessToken);
  const { personalStorageId } = useDirectoryStore();
  const { isFavorite, toggleFavorite, favorites: storeFavorites, loadFavorites } = useFavorites();
  const { setOnUploadComplete } = useDragDropStore();

  const [recentFiles, setRecentFiles] = useState<FileMetadata[]>([]);
  const [sharedDirectories, setSharedDirectories] = useState<SharedDirectory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const showToast = useToastStore((s) => s.showToast);

  const [convertFileData, setConvertFileData] = useState<{
    id: string;
    filename: string;
    mimeType: string;
    extension: string;
  } | null>(null);
  const [shareModalState, setShareModalState] = useState<{
    itemId: string;
    itemName: string;
  } | null>(null);
  const [renameState, setRenameState] = useState<{
    id: string;
    name: string;
    extension?: string;
    type: 'file' | 'directory';
  } | null>(null);
  const [itemsWithLinks, setItemsWithLinks] = useState<Set<string>>(new Set());
  const [contextMenuDir, setContextMenuDir] = useState<{
    id: string;
    directoryId: string;
    name: string;
    trigger: HTMLElement;
  } | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);

  const [inviteDir, setInviteDir] = useState<{ id: string; name: string } | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const handleDirContextMenu = (e: React.MouseEvent, dir: SharedDirectory) => {
    e.preventDefault();
    setContextMenuDir({
      id: dir.id,
      directoryId: dir.directory_id,
      name: dir.name,
      trigger: e.currentTarget as HTMLElement,
    });
    if (e.type === 'click') {
      const rect = e.currentTarget.getBoundingClientRect();
      setContextMenuPos({ x: rect.right - 224, y: rect.bottom + 4 });
    } else {
      setContextMenuPos({ x: e.clientX, y: e.clientY });
    }
  };

  const handleOpenInvite = () => {
    if (!contextMenuDir) return;
    setInviteDir({ id: contextMenuDir.id, name: contextMenuDir.name });
    setInviteUsername('');
    setInviteError('');
    setContextMenuDir(null);
    setContextMenuPos(null);
  };

  const closeContextMenu = () => {
    setContextMenuDir(null);
    setContextMenuPos(null);
  };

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

  const refreshDashboard = useCallback(
    async (forceFavorites = false) => {
      if (!accessToken) return;
      const request = Symbol();
      sequence.current = request;
      bump((n) => n + 1);
      const [recent, shared, favorites] = await Promise.allSettled([
        getRecentFiles(accessToken, RECENT_FILES_LIMIT),
        getSharedWithMe(accessToken, SHARED_DIRECTORIES_LIMIT),
        loadFavorites(accessToken, forceFavorites),
      ]);
      if (request !== sequence.current) return;
      const files = recent.status === 'fulfilled' ? recent.value.files : [];
      setRecentFiles(files);
      setSharedDirectories(shared.status === 'fulfilled' ? shared.value : []);
      const links = new Set(files.filter((f) => f.has_share_links).map((f) => f.id));
      useFavoritesStore.getState().favorites.forEach((f) => {
        if (f.has_share_links) links.add(f.id);
      });
      setItemsWithLinks(links);
      setError(
        [recent, shared, favorites].some((r) => r.status === 'rejected')
          ? 'Не удалось обновить быстрый доступ. Повторить'
          : '',
      );
      setIsLoading(false);
    },
    [accessToken, loadFavorites],
  );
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
  const handleDownload = useCallback(
    async (fileId: string) => {
      if (!accessToken) return;
      const file =
        recentFiles.find((f) => f.id === fileId) || storeFavorites.find((f) => f.id === fileId);
      if (!file) return;
      try {
        const { url } = await getFileContentUrl(accessToken, fileId);
        const response = await fetch(url);
        const blob = await response.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = file.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(link.href), 100);
      } catch (err) {
        console.error('Ошибка скачивания:', err);
        showToast('Не удалось скачать файл', 'error');
      }
    },
    [accessToken, recentFiles, storeFavorites, showToast],
  );

  const handleConvert = useCallback(
    (fileId: string) => {
      const file =
        recentFiles.find((f) => f.id === fileId) || storeFavorites.find((f) => f.id === fileId);
      if (!file) return;
      setConvertFileData({
        id: file.id,
        filename: file.filename,
        mimeType: file.mime_type,
        extension: file.extension,
      });
    },
    [recentFiles, storeFavorites],
  );

  useOnFileConverted(
    useCallback(() => {
      void refreshDashboard();
    }, [refreshDashboard]),
  );

  const handleRenameFile = useCallback(
    async (newName: string) => {
      if (!accessToken || !renameState) return;
      await renameFile(accessToken, renameState.id, newName);
      const oldName = renameState.name;
      showToast(`Файл «${oldName}» переименован в «${newName}»`, 'success');
      await refreshDashboard();
    },
    [accessToken, renameState, showToast, refreshDashboard],
  );

  const handleRenameDirectory = useCallback(
    async (newName: string) => {
      if (!accessToken || !renameState) return;
      await renameDirectory(accessToken, renameState.id, newName);
      const oldName = renameState.name;
      showToast(`Папка «${oldName}» переименована в «${newName}»`, 'success');
      await refreshDashboard();
    },
    [accessToken, renameState, showToast, refreshDashboard],
  );

  const handleToggleFavorite = async (fileId: string) => {
    const wasFavorite = isFavorite(fileId);
    const sourceFile =
      recentFiles.find((f) => f.id === fileId) || storeFavorites.find((f) => f.id === fileId);
    const name = sourceFile?.filename || 'Файл';

    try {
      await toggleFavorite(fileId);
      await refreshDashboard(true);
      let undoing = false;
      showToast(
        `«${name}» ${!wasFavorite ? 'добавлен в избранное' : 'удалён из избранного'}`,
        'favorite',
        'Отменить',
        async () => {
          if (undoing) return;
          undoing = true;
          try {
            await toggleFavorite(fileId);
            await refreshDashboard(true);
          } catch (err) {
            console.error('Failed to undo favorite:', err);
          }
        },
      );
    } catch (err) {
      console.error('Failed to toggle favorite:', err);
      await refreshDashboard(true);
    }
  };

  const displayFavorites = storeFavorites.slice(0, FAVORITES_LIMIT);

  const own = sharedDirectories.find((d) => d.owner_id === user?.id || d.role === 'admin');
  const first = recentFiles[0];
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
      {error && (
        <button className="text-sm text-brand" onClick={() => void refreshDashboard()}>
          {error}
        </button>
      )}
      {!isLoading &&
        !!(recentFiles.length || sharedDirectories.length || displayFavorites.length) && (
          <details className="group/quick">
            <summary className="cursor-pointer rounded-theme border border-theme bg-theme-secondary px-5 py-4 font-medium hover:bg-theme-hover">
              Быстрый доступ{' '}
              <span className="ml-2 text-sm font-normal text-theme-secondary">
                Файлы, папки и избранное
              </span>
            </summary>
            <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
              {recentFiles.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Недавние файлы</CardTitle>
                    <UILink to={`/directories/${personalStorageId}`}>Смотреть все</UILink>
                  </CardHeader>
                  <div className="space-y-4">
                    {recentFiles.map((file) => (
                      <FileItem
                        showProperties
                        key={file.id}
                        id={file.id}
                        name={file.filename}
                        date={formatDate(file.created_at)}
                        size={formatFileSize(file.size)}
                        type={resolveFileIconType(file.mime_type, file.extension)}
                        to={`/files/${file.id}`}
                        isFavorite={isFavorite(file.id)}
                        hasShareLinks={itemsWithLinks.has(file.id)}
                        onToggleFavorite={handleToggleFavorite}
                        onRename={(id) => {
                          const f = recentFiles.find((d) => d.id === id);
                          if (f)
                            setRenameState({
                              id: f.id,
                              name: f.filename,
                              extension: f.extension,
                              type: 'file',
                            });
                        }}
                        onDownload={handleDownload}
                        onConvert={handleConvert}
                        onShare={(id) => {
                          const f = recentFiles.find((d) => d.id === id);
                          if (f) setShareModalState({ itemId: f.id, itemName: f.filename });
                        }}
                      />
                    ))}
                  </div>
                </Card>
              )}

              {sharedDirectories.length > 0 && (
                <Card onContextMenu={(e) => e.preventDefault()}>
                  <CardHeader>
                    <CardTitle>Общие директории</CardTitle>
                    <UILink to="/directories">Смотреть все</UILink>
                  </CardHeader>
                  <div className="space-y-4">
                    {sharedDirectories.map((dir) => (
                      <DirectoryItem
                        key={dir.id}
                        id={dir.id}
                        sizeBytes={dir.size_bytes}
                        name={dir.name}
                        to={`/directories/${dir.directory_id}`}
                        onContextMenu={(e) => handleDirContextMenu(e, dir)}
                        onMoreClick={(e) => handleDirContextMenu(e, dir)}
                      />
                    ))}
                  </div>
                </Card>
              )}
              {displayFavorites.length > 0 && (
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Избранное</CardTitle>
                      <UILink to="/favorites">Смотреть все</UILink>
                    </CardHeader>

                    <div className={'grid grid-cols-1 sm:grid-cols-3 gap-4'}>
                      {displayFavorites.map((fav) => (
                        <FileItem
                          showProperties
                          key={fav.id}
                          id={fav.id}
                          name={fav.filename}
                          date={formatDate(fav.favorited_at)}
                          size={formatFileSize(fav.size)}
                          type={resolveFileIconType(fav.mime_type, fav.extension)}
                          to={`/files/${fav.id}`}
                          isFavorite={isFavorite(fav.id)}
                          hasShareLinks={itemsWithLinks.has(fav.id)}
                          onToggleFavorite={handleToggleFavorite}
                          onRename={(id) => {
                            const f = storeFavorites.find((d) => d.id === id);
                            if (f)
                              setRenameState({
                                id: f.id,
                                name: f.filename,
                                extension: f.extension,
                                type: 'file',
                              });
                          }}
                          onDownload={handleDownload}
                          onConvert={handleConvert}
                          onShare={(id) => {
                            const f = storeFavorites.find((d) => d.id === id);
                            if (f) setShareModalState({ itemId: f.id, itemName: f.filename });
                          }}
                        />
                      ))}
                    </div>
                  </Card>
                </div>
              )}
            </div>
          </details>
        )}
      {convertFileData && (
        <ConvertModal
          key={convertFileData.id}
          onClose={() => setConvertFileData(null)}
          fileId={convertFileData.id}
          fileName={convertFileData.filename}
          mimeType={convertFileData.mimeType}
          extension={convertFileData.extension}
        />
      )}

      <ContextMenu
        isOpen={!!contextMenuDir}
        onClose={closeContextMenu}
        position={contextMenuPos}
        trigger={contextMenuDir?.trigger}
      >
        <button
          type="button"
          onClick={() => {
            if (!contextMenuDir) return;
            setRenameState({
              id: contextMenuDir.directoryId,
              name: contextMenuDir.name,
              type: 'directory',
            });
            closeContextMenu();
          }}
          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-theme-secondary hover:bg-theme-hover transition-colors group"
        >
          <Pencil size={16} className="group-hover:text-yellow-500 transition-colors" />
          Переименовать
        </button>
        <button
          type="button"
          onClick={handleOpenInvite}
          className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-theme-secondary hover:bg-theme-hover transition-colors group"
        >
          <UserPlus size={16} className="group-hover:text-green-500 transition-colors" />
          Пригласить
        </button>
        {contextMenuDir && (
          <ItemPropertiesAction
            separated
            target={{ kind: 'directory', id: contextMenuDir.directoryId }}
            focusTarget={() => contextMenuDir.trigger}
            onSelect={closeContextMenu}
          />
        )}
      </ContextMenu>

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

      {renameState && accessToken && (
        <RenameModal
          isOpen={true}
          onClose={() => setRenameState(null)}
          currentName={renameState.name}
          extension={renameState.extension}
          type={renameState.type}
          onRename={renameState.type === 'file' ? handleRenameFile : handleRenameDirectory}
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
          onLinksChanged={(hasLinks) => {
            bump((n) => n + 1);
            setItemsWithLinks((prev) => {
              const next = new Set(prev);
              if (hasLinks) next.add(shareModalState.itemId);
              else next.delete(shareModalState.itemId);
              return next;
            });
          }}
        />
      )}
    </div>
  );
};

export default DashboardPage;
