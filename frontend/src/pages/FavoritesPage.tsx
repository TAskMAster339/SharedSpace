import { PhotoGallery } from '../components/ui/PhotoGallery';
import { useFavoritesStore } from '../store/favoritesStore';
import { SelectableExplorer, runSelection } from '../components/ui/SelectableExplorer';
import { downloadExplorerArchive } from '../utils/explorerArchive';
import { playTrack, resumeTrack, toggleTrack, useAudioPlayback } from '../store/audioPlaybackStore';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Star, List, LayoutGrid, Play } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useDragDropStore } from '../store/dragDropStore';
import { useFavorites } from '../hooks/useFavorites';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { addFavorite, removeFavorite, getFavorites, FavoriteFile } from '../api/favorites';
import { softDeleteFile, restoreFile, renameFile, getFileContentUrl } from '../api/files';
import { ApiError } from '../api/client';
import { ViewToggle, ViewMode } from '../components/ui/ViewToggle';
import { ItemGroup } from '../components/ui/ItemGroup';
import { FileItem } from '../components/ui/FileItem';
import { FileGridItem } from '../components/ui/FileGridItem';
import { EmptyState } from '../components/ui/EmptyState';
import { ContextMenu } from '../components/ui/ContextMenu';
import { ConvertModal } from '../components/ui/ConvertModal';
import { RenameModal } from '../components/ui/RenameModal';
import { ShareLinkModal } from '../components/ui/ShareLinkModal';
import { formatFileSize, formatDate } from '../utils/format';
import { useToastStore } from '../hooks/useToast';
import SEOHead from '../components/SEOHead';
import { resolveFileIconType } from '../utils/fileType';

const PAGE_LIMIT = 20;

const FavoritesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab');
  const purpose =
    tab === 'video' ? 'video' : tab === 'music' ? 'audio' : tab === 'photos' ? 'image' : 'general';
  const playbackTrack = useAudioPlayback((state) => state.track);
  const playbackActive = useAudioPlayback((state) => state.playing);
  const playbackRequest = useRef<AbortController>();
  useEffect(() => () => playbackRequest.current?.abort(), [purpose]);

  const trackPath = (file: FavoriteFile) => {
    const path = `/files/${file.id}`;
    if (file.mime_type.startsWith('video/')) return path + '?playlist=favorites';
    if (purpose !== 'audio') return path;
    return `${path}?${new URLSearchParams({
      playlist: 'favorites',
      cursor: `${file.favorited_at}|${file.id}`,
    })}`;
  };
  const accessToken = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id);
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const { toggleFavorite } = useFavorites();
  const { setOnUploadComplete } = useDragDropStore();
  const [files, setFiles] = useState<FavoriteFile[]>([]);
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
    fromViewer?: boolean;
  } | null>(null);
  const [renameState, setRenameState] = useState<{
    id: string;
    name: string;
    extension?: string;
    fromViewer?: boolean;
    type: 'file' | 'directory';
  } | null>(null);
  const [itemsWithLinks, setItemsWithLinks] = useState<Set<string>>(new Set());

  const [cursor, setCursor] = useState<string | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('directoryViewMode') as ViewMode) || 'grid';
  });
  const [pageMenuPos, setPageMenuPos] = useState<{ x: number; y: number } | null>(null);

  const loadFavorites = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    setError('');
    setCursor(undefined);
    setHasMore(false);

    try {
      const data = await getFavorites(accessToken, { purpose, limit: PAGE_LIMIT });
      setFiles(data.favorites);
      setItemsWithLinks(new Set(data.favorites.filter((f) => f.has_share_links).map((f) => f.id)));
      setCursor(data.next_cursor);
      setHasMore(!!data.next_cursor);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось загрузить избранное.');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, purpose]);

  useEffect(() => {
    loadFavorites();
  }, [accessToken, loadFavorites]);

  useEffect(() => {
    setOnUploadComplete(() => {
      loadFavorites();
    });

    return () => {
      setOnUploadComplete(null);
    };
  }, [accessToken, setOnUploadComplete, loadFavorites]);

  const loadMore = useCallback(async () => {
    if (!accessToken || !cursor || isLoadingMore) return false;
    setIsLoadingMore(true);
    return getFavorites(accessToken, { purpose, limit: PAGE_LIMIT, cursor })
      .then((data) => {
        setFiles((prev) => [...prev, ...data.favorites]);
        setCursor(data.next_cursor);
        setHasMore(!!data.next_cursor);
        return true;
      })
      .catch((err) => {
        console.error('Failed to load more favorites:', err);
        return false;
      })
      .finally(() => setIsLoadingMore(false));
  }, [accessToken, cursor, isLoadingMore, purpose]);

  const { sentinelRef } = useInfiniteScroll(loadMore, hasMore && !isLoadingMore);

  useEffect(() => {
    localStorage.setItem('directoryViewMode', viewMode);
  }, [viewMode]);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
  }, []);

  const handlePageContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setPageMenuPos({ x: e.clientX, y: e.clientY });
  }, []);

  const closePageMenu = useCallback(() => {
    setPageMenuPos(null);
  }, []);

  const handleToggleFavorite = async (fileId: string) => {
    if (!accessToken) return;
    const file = files.find((f) => f.id === fileId);
    const name = file?.filename || 'Файл';
    setFiles((prev) => prev.filter((f) => f.id !== fileId));

    try {
      await toggleFavorite(fileId);
      let undoing = false;
      showToast(`«${name}» удалён из избранного`, 'favorite', 'Отменить', async () => {
        if (undoing) return;
        undoing = true;
        try {
          await toggleFavorite(fileId);
          if (file) setFiles((prev) => [...prev, file]);
        } catch (err) {
          console.error('Failed to undo favorite:', err);
        }
      });
    } catch {
      const data = await getFavorites(accessToken, { purpose, limit: PAGE_LIMIT });
      setFiles(data.favorites);
      setCursor(data.next_cursor);
      setHasMore(!!data.next_cursor);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!accessToken) return;
    const file = files.find((f) => f.id === fileId);
    const name = file?.filename || 'Файл';

    setFiles((prev) => prev.filter((f) => f.id !== fileId));

    try {
      await softDeleteFile(accessToken, fileId);
      refreshUser();
      let undoing = false;
      showToast(`«${name}» перемещён в корзину`, 'undo', 'Отменить', async () => {
        if (undoing) return;
        undoing = true;
        try {
          await restoreFile(accessToken, fileId);
          if (file) setFiles((prev) => [...prev, file]);
        } catch (err) {
          console.error('Failed to restore file:', err);
        }
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось удалить файл.');
      const data = await getFavorites(accessToken, { purpose, limit: PAGE_LIMIT });
      setFiles(data.favorites);
      setCursor(data.next_cursor);
      setHasMore(!!data.next_cursor);
    }
  };

  const handleDownload = useCallback(
    async (fileId: string) => {
      if (!accessToken) return;
      const file = files.find((f) => f.id === fileId);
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
    [accessToken, files, showToast],
  );

  const handleConvert = useCallback(
    (fileId: string) => {
      const file = files.find((f) => f.id === fileId);
      if (!file) return;
      setConvertFileData({
        id: file.id,
        filename: file.filename,
        mimeType: file.mime_type,
        extension: file.extension,
      });
    },
    [files],
  );

  const handleRenameFile = useCallback(
    async (newName: string) => {
      if (!accessToken || !renameState) return;
      const oldName = renameState.name;
      await renameFile(accessToken, renameState.id, newName);
      showToast(`Файл «${oldName}» переименован в «${newName}»`, 'success');
      await loadFavorites();
    },
    [accessToken, renameState, showToast, loadFavorites],
  );

  const startFavorite = async (file: FavoriteFile, toggle: boolean) => {
    if (!accessToken) return;
    playbackRequest.current?.abort();
    const cursor = `${file.favorited_at}|${file.id}`;
    const active = useAudioPlayback.getState().track;
    if (active?.id === file.id && active.favoriteCursor === cursor) {
      if (toggle) toggleTrack();
      else resumeTrack();
      return;
    }
    const controller = new AbortController();
    playbackRequest.current = controller;
    try {
      const { url } = await getFileContentUrl(accessToken, file.id, controller.signal);
      if (!controller.signal.aborted) {
        playTrack({
          id: file.id,
          src: url,
          name: file.filename,
          cover: file.cover_url,
          collection: 'Избранная музыка',
          favoriteCursor: cursor,
        });
      }
    } catch {
      if (!controller.signal.aborted) showToast('Не удалось запустить трек', 'error');
    }
  };

  return (
    <div className="flex flex-col flex-1 space-y-6" onContextMenu={handlePageContextMenu}>
      <SEOHead title="Избранное" description="Файлы, отмеченные звёздочкой для быстрого доступа." />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-theme-primary mb-1 flex items-center gap-2">
            <Star size={28} className="text-yellow-400 shrink-0" />
            Избранное
          </h1>
          <p className="text-sm text-theme-muted">Файлы, отмеченные звёздочкой</p>
        </div>
        {purpose === 'general' && (
          <ViewToggle
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            className="mt-1"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={purpose === 'general'}
          className="rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => setSearchParams({})}
        >
          Файлы
        </button>
        <button
          type="button"
          aria-pressed={purpose === 'audio'}
          className="rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => setSearchParams({ tab: 'music' })}
        >
          Музыка
        </button>
        <button
          type="button"
          aria-pressed={purpose === 'video'}
          className="rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => setSearchParams({ tab: 'video' })}
        >
          Видео
        </button>
        <button
          type="button"
          aria-pressed={purpose === 'image'}
          className="rounded-theme border border-theme px-3 py-1.5 text-sm aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => setSearchParams({ tab: 'photos' })}
        >
          Избранные картинки
        </button>
        {purpose === 'audio' && !isLoading && files.length > 0 && (
          <button
            type="button"
            onClick={() => void startFavorite(files[0], false)}
            className="ml-auto inline-flex items-center gap-2 rounded-theme bg-brand px-4 py-2 text-sm font-medium text-theme-on-brand motion-safe:transition-transform motion-safe:active:scale-95"
          >
            <Play size={16} aria-hidden="true" />
            Слушать
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="text-sm text-theme-muted py-8 text-center">Загрузка...</p>
      ) : error ? (
        <p className="text-danger text-sm py-8 text-center">{error}</p>
      ) : files.length === 0 && !hasMore ? (
        <EmptyState
          icon={<Star size={24} />}
          description="Здесь появятся файлы, отмеченные звёздочкой."
        />
      ) : (
        <SelectableExplorer
          key={purpose}
          keys={files.map((file) => file.id)}
          operations={[
            {
              kind: 'download',
              label: 'Скачать',
              run: async (keys) => {
                if (!accessToken) return;
                await downloadExplorerArchive(
                  accessToken,
                  files
                    .filter((file) => keys.includes(file.id))
                    .map((file) => ({
                      id: file.id,
                      name: file.filename,
                      size: file.size,
                      kind: 'file',
                    })),
                  new AbortController().signal,
                );
              },
            },
            {
              kind: 'unfavorite',
              label: 'Убрать из избранного',
              run: async (keys) => {
                if (!accessToken) return;
                const completed = await runSelection(
                  keys,
                  (key) => key,
                  (key) => removeFavorite(accessToken, key),
                );
                setFiles((previous) => previous.filter((file) => !completed.includes(file.id)));
                if (completed.length)
                  void useFavoritesStore.getState().loadFavorites(accessToken, true);
                return completed;
              },
              undo: async (keys) => {
                const auth = useAuthStore.getState();
                if (!auth.accessToken || auth.user?.id !== userId) return [];
                const token = auth.accessToken;
                const restored = await runSelection(
                  keys,
                  (key) => key,
                  (key) => addFavorite(token, key),
                );
                if (restored.length) {
                  void useFavoritesStore.getState().loadFavorites(token, true);
                  await loadFavorites();
                }
                return restored;
              },
            },
          ]}
        >
          {(wrap) =>
            purpose === 'image' ? (
              <>
                <PhotoGallery
                  pagination={{ hasMore: hasMore, loading: isLoadingMore, load: loadMore }}
                  photos={files}
                  renderTile={(id, tile) => wrap(id, 'grid', tile)}
                  token={accessToken}
                  favorites={new Set(files.map((file) => file.id))}
                  onFavorite={handleToggleFavorite}
                  getActions={(photo, inViewer) => ({
                    properties: { kind: 'file', id: photo.id },
                    onDownload: () => void handleDownload(photo.id),
                    onConvert: () => handleConvert(photo.id),
                    onShare: () =>
                      setShareModalState({
                        itemId: photo.id,
                        itemName: photo.filename,
                        fromViewer: inViewer,
                      }),
                    onRename: () => {
                      const file = files.find((entry) => entry.id === photo.id);
                      if (file)
                        setRenameState({
                          id: file.id,
                          name: file.filename,
                          extension: file.extension,
                          fromViewer: inViewer,
                          type: 'file',
                        });
                    },
                    onDelete: () => void handleDeleteFile(photo.id),
                  })}
                />
                {hasMore && <div ref={sentinelRef} />}
                {isLoadingMore && <p role="status">Загрузка фотографий…</p>}
              </>
            ) : (
              <>
                <div className="space-y-6">
                  <ItemGroup
                    title={purpose === 'audio' ? 'Избранная музыка' : 'Файлы'}
                    viewMode={
                      purpose === 'audio' ? 'list' : purpose === 'video' ? 'grid' : viewMode
                    }
                    hasMore={hasMore}
                    isLoadingMore={isLoadingMore}
                    sentinelRef={sentinelRef}
                  >
                    {files.map((file) =>
                      wrap(
                        file.id,
                        purpose === 'audio' ? 'list' : purpose === 'video' ? 'grid' : viewMode,
                        purpose === 'video' || (purpose !== 'audio' && viewMode === 'grid') ? (
                          <FileGridItem
                            showProperties
                            key={file.id}
                            id={file.id}
                            name={file.filename}
                            coverUrl={file.cover_url}
                            size={formatFileSize(file.size)}
                            type={resolveFileIconType(file.mime_type, file.extension)}
                            to={trackPath(file)}
                            isFavorite={true}
                            hasShareLinks={itemsWithLinks.has(file.id)}
                            onToggleFavorite={handleToggleFavorite}
                            onRename={(id) => {
                              const f = files.find((d) => d.id === id);
                              if (f)
                                setRenameState({
                                  id: f.id,
                                  name: f.filename,
                                  extension: f.extension,
                                  type: 'file',
                                });
                            }}
                            onDelete={handleDeleteFile}
                            onDownload={handleDownload}
                            onConvert={handleConvert}
                            onShare={(id) => {
                              const f = files.find((d) => d.id === id);
                              if (f) setShareModalState({ itemId: f.id, itemName: f.filename });
                            }}
                          />
                        ) : (
                          <FileItem
                            showProperties
                            key={file.id}
                            id={file.id}
                            name={file.filename}
                            coverUrl={file.cover_url}
                            date={formatDate(file.favorited_at)}
                            size={formatFileSize(file.size)}
                            type={resolveFileIconType(file.mime_type, file.extension)}
                            to={trackPath(file)}
                            onPlaybackToggle={
                              purpose === 'audio' ? () => void startFavorite(file, true) : undefined
                            }
                            playbackSelected={
                              playbackTrack?.id === file.id && !!playbackTrack.favoriteCursor
                            }
                            playing={
                              playbackActive &&
                              playbackTrack?.id === file.id &&
                              !!playbackTrack.favoriteCursor
                            }
                            isFavorite={true}
                            hasShareLinks={itemsWithLinks.has(file.id)}
                            onToggleFavorite={handleToggleFavorite}
                            onRename={(id) => {
                              const f = files.find((d) => d.id === id);
                              if (f)
                                setRenameState({
                                  id: f.id,
                                  name: f.filename,
                                  extension: f.extension,
                                  type: 'file',
                                });
                            }}
                            onDelete={handleDeleteFile}
                            onDownload={handleDownload}
                            onConvert={handleConvert}
                            onShare={(id) => {
                              const f = files.find((d) => d.id === id);
                              if (f) setShareModalState({ itemId: f.id, itemName: f.filename });
                            }}
                          />
                        ),
                      ),
                    )}
                  </ItemGroup>
                </div>
              </>
            )
          }
        </SelectableExplorer>
      )}

      <div className="flex-1" />

      <ContextMenu isOpen={!!pageMenuPos} onClose={closePageMenu} position={pageMenuPos}>
        <div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleViewModeChange(viewMode === 'grid' ? 'list' : 'grid');
              closePageMenu();
            }}
            className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
          >
            {viewMode === 'grid' ? (
              <List size={18} className="group-hover:text-brand transition-colors sm:size-4" />
            ) : (
              <LayoutGrid
                size={18}
                className="group-hover:text-brand transition-colors sm:size-4"
              />
            )}
            Сменить вид
          </button>
        </div>
      </ContextMenu>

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

      {renameState && accessToken && (
        <RenameModal
          native={renameState.fromViewer}
          isOpen={true}
          onClose={() => setRenameState(null)}
          currentName={renameState.name}
          extension={renameState.extension}
          type={renameState.type}
          onRename={handleRenameFile}
        />
      )}

      {shareModalState && accessToken && (
        <ShareLinkModal
          isOpen
          native={shareModalState.fromViewer}
          onClose={() => setShareModalState(null)}
          itemId={shareModalState.itemId}
          itemName={shareModalState.itemName}
          itemType="file"
          accessToken={accessToken}
          onLinksChanged={(hasLinks) => {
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

export default FavoritesPage;
