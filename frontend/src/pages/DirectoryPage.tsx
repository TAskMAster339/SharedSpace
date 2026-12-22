import { OwnershipModal } from '../components/ui/OwnershipModal';
import { TransferTarget } from '../api/ownership';
import { SessionBanner, togetherAction } from '../components/Together';
import { useLiveDirectory, readDirectoryWindow } from '../hooks/useLiveDirectory';
import { useDirectorySearch } from '../hooks/useDirectorySearch';
import videoActions from '../assets/video/actions.svg';
import nestedActions from '../assets/video/nested.svg';
import videoBack from '../assets/video/back.svg';
import videoPlus from '../assets/video/plus.svg';
import { DirectoryContentsView } from '../components/ui/DirectoryContentsView';
import { DirectorySortMenuItems, DirectorySortState } from '../components/ui/DirectorySort';
import { filterMediaFiles, mediaAccept } from '../utils/mediaUpload';
import { Film } from 'lucide-react';
import { PhotoGallery } from '../components/ui/PhotoGallery';
import { addFavorite, removeFavorite } from '../api/favorites';
import { useFavoritesStore } from '../store/favoritesStore';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Upload,
  Folder,
  FolderPlus,
  Music,
  Play,
  Image,
  Images,
  Settings,
  ChevronRight,
  Home,
  Users,
  ArrowLeft,
  LayoutGrid,
  List,
  Share2,
} from 'lucide-react';
import { playTrack, resumeTrack, toggleTrack, useAudioPlayback } from '../store/audioPlaybackStore';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import { useDragDropStore } from '../store/dragDropStore';
import { useUploadStore } from '../store/uploadStore';
import { useSharedDirectories } from '../hooks/useSharedDirectories';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { Modal } from '../components/ui/Modal';
import { DropZone } from '../components/ui/DropZone';
import { DirectoryViewControls } from '../components/ui/DirectoryViewControls';
import { ViewMode } from '../components/ui/ViewToggle';
import { ContextMenu } from '../components/ui/ContextMenu';
import { ExplorerActions, type MenuPoint } from '../components/ui/ExplorerActions';
import { ExplorerSelectionItem } from '../components/ui/ExplorerSelectionItem';
import { ExplorerSurface } from '../components/ui/ExplorerSurface';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { useExplorerDrag } from '../hooks/useExplorerDrag';
import { useExplorerSelection } from '../hooks/useExplorerSelection';
import { downloadExplorerArchive, saveExplorerDownload } from '../utils/explorerArchive';
import {
  collectExplorerBatch,
  describeExplorerBatch,
  explorerKey,
  runExplorerBatch,
  type ExplorerEntry,
} from '../utils/explorerBatch';
import { ItemGroup } from '../components/ui/ItemGroup';
import { Button } from '../components/ui/Button';
import { FolderGridItem } from '../components/ui/FolderGridItem';
import { FileGridItem } from '../components/ui/FileGridItem';
import { FolderItem } from '../components/ui/FolderItem';
import { FileItem } from '../components/ui/FileItem';
import { MoveFileModal } from '../components/ui/MoveFileModal';
import { RenameModal } from '../components/ui/RenameModal';
import { ShareLinkModal } from '../components/ui/ShareLinkModal';
import { ConvertModal } from '../components/ui/ConvertModal';
import { useOnFileConverted } from '../hooks/useFileConversion';
import {
  getDirectoryContents,
  getDirectoryById,
  getDirectoryPath,
  createDirectory,
  softDeleteDirectory,
  renameDirectory,
  updateDirectory,
  restoreDirectory,
  setDirectoryCover,
  removeDirectoryCover,
  DirectoryContents,
  Directory,
  DirectoryPaginationParams,
  File as DirectoryFile,
} from '../api/directories';
import {
  getFileMetadata,
  type ConversionResponse,
  softDeleteFile,
  restoreFile,
  moveFile,
  renameFile,
  getFileContentUrl,
} from '../api/files';
import { createShareLink, createDirectoryShareLink } from '../api/sharelinks';
import { ApiError } from '../api/client';
import { formatFileSize, formatDate } from '../utils/format';
import { useFavorites } from '../hooks/useFavorites';
import { useToastStore } from '../hooks/useToast';
import SEOHead from '../components/SEOHead';
import { resolveFileIconType } from '../utils/fileType';

interface BreadcrumbItem {
  id: string;
  name: string;
  isRoot?: boolean;
  isShared?: boolean;
}

const DEFAULT_SORT: DirectorySortState = { field: null, order: 'asc' };

const DirectoryPage: React.FC = () => {
  const { startDrag, preview: dragPreview } = useExplorerDrag();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const { personalStorageId, currentSection, setCurrentSection, directorySorts, setDirectorySort } =
    useDirectoryStore();
  const { isShared: checkIsShared, isLoading: isLoadingShared } = useSharedDirectories();
  const { setTargetDirectoryId, setOnUploadComplete } = useDragDropStore();

  const [directoryContents, setDirectoryContents] = useState<DirectoryContents | null>(null);
  const [isSavingCover, setIsSavingCover] = useState(false);
  const [coverTarget, setCoverTarget] = useState<{ id: string; url?: string }>();
  const [directoryInfo, setDirectoryInfo] = useState<Directory | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const sortDirectoryId = id === 'personal' ? personalStorageId : id;
  const sort = (sortDirectoryId && directorySorts[sortDirectoryId]) || DEFAULT_SORT;
  const currentDirectory = useRef(sortDirectoryId);
  currentDirectory.current = sortDirectoryId;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const sortParams = useMemo<DirectoryPaginationParams>(
    () => (sort.field ? { sort_by: sort.field, order: sort.order } : {}),
    [sort.field, sort.order],
  );
  const loadVersion = useRef(0);
  const directoryRequest = useRef<AbortController | null>(null);
  const moreRequests = useRef(new Set<AbortController>());
  const [isSorting, setIsSorting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('directoryViewMode') as ViewMode) || 'grid';
  });
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const addUploadTasks = useUploadStore((s) => s.addTasks);
  const [isCreateFolderModalOpen, setIsCreateFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const { isFavorite, toggleFavorite, loadFavorites } = useFavorites();
  useEffect(() => {
    if (accessToken) void loadFavorites(accessToken);
  }, [accessToken, loadFavorites]);
  const showToast = useToastStore((state) => state.showToast);
  const [isShared, setIsShared] = useState(false);
  const [isDirectlyShared, setIsDirectlyShared] = useState(false);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [moveFileId, setMoveFileId] = useState<string>('');
  const [moveFileName, setMoveFileName] = useState<string>('');
  const [moveFromViewer, setMoveFromViewer] = useState(false);
  const [moveItemType, setMoveItemType] = useState<'file' | 'directory'>('file');
  const [shareModalState, setShareModalState] = useState<{
    itemId: string;
    itemName: string;
    itemType: 'file' | 'directory';
    fromViewer?: boolean;
  } | null>(null);
  const [transfer, setTransfer] = useState<TransferTarget>();
  const [renameState, setRenameState] = useState<{
    id: string;
    name: string;
    extension?: string;
    fromViewer?: boolean;
    type: 'file' | 'directory';
  } | null>(null);
  const [shareLinkRefreshKey, setShareLinkRefreshKey] = useState(0);
  const [convertFileData, setConvertFileData] = useState<{
    id: string;
    filename: string;
    mimeType: string;
    extension: string;
  } | null>(null);

  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenuPos({ x: e.clientX, y: e.clientY });
  }, []);

  const closeContextMenu = useCallback(() => {
    setContextMenuPos(null);
  }, []);

  const PAGE_LIMIT = 20;
  const [allSubdirectories, setAllSubdirectories] = useState<Directory[]>([]);
  const [allFiles, setAllFiles] = useState<DirectoryFile[]>([]);
  const playbackTrackId = useAudioPlayback((state) => state.track?.id);
  const playbackActive = useAudioPlayback((state) => state.playing);
  const playbackRequest = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => playbackRequest.current?.abort(), [id]);

  const [filesCursor, setFilesCursor] = useState<string | undefined>();
  const [dirsCursor, setDirsCursor] = useState<string | undefined>();
  const [hasMoreFiles, setHasMoreFiles] = useState(false);
  const [hasMoreDirs, setHasMoreDirs] = useState(false);
  const [isLoadingMoreDirs, setIsLoadingMoreDirs] = useState(false);
  const [isLoadingMoreFiles, setIsLoadingMoreFiles] = useState(false);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const location = useLocation();

  // Используем refs для предотвращения повторных вызовов
  const redirectDone = useRef(false);
  const isUndoingRef = useRef(false);
  const breadcrumbLoadIdRef = useRef(0);
  const [actualId, setActualId] = useState<string | null>(null);

  // --- Функция загрузки breadcrumbs ---
  const loadBreadcrumbs = useCallback(
    async (directoryId: string): Promise<boolean> => {
      if (!accessToken) return false;

      const crumbId = ++breadcrumbLoadIdRef.current;

      try {
        const { path } = await getDirectoryPath(accessToken, directoryId);

        const crumbs: BreadcrumbItem[] = path.map((item) => ({
          id: item.id,
          name: item.type === 'root' ? 'Личное хранилище' : item.name,
          isRoot: item.type === 'root',
          isShared: item.is_shared,
        }));

        if (crumbId !== breadcrumbLoadIdRef.current) return false;
        setBreadcrumbs(crumbs);
        return crumbs.some((c) => c.isShared);
      } catch {
        if (crumbId !== breadcrumbLoadIdRef.current) return false;
        setBreadcrumbs([
          {
            id: directoryId,
            name: directoryInfo?.name || 'Текущая папка',
          },
        ]);
        return false;
      }
    },
    [accessToken, directoryInfo],
  );

  // --- Функция загрузки содержимого ---
  const loadDirectory = useCallback(
    async (dirId: string, skipLoading = false) => {
      if (!accessToken || !dirId || !mounted.current || currentDirectory.current !== dirId) return;
      const version = ++loadVersion.current;
      directoryRequest.current?.abort();
      moreRequests.current.forEach((request) => request.abort());
      moreRequests.current.clear();
      const controller = new AbortController();
      directoryRequest.current = controller;
      setIsLoadingMoreDirs(false);
      setIsLoadingMoreFiles(false);

      setTargetDirectoryId(dirId);

      if (!skipLoading) {
        setIsLoading(true);
      } else {
        setIsSorting(true);
      }
      setError(null);

      try {
        const targetSort = useDirectoryStore.getState().directorySorts[dirId] || DEFAULT_SORT;
        const pagination: DirectoryPaginationParams = {
          files_limit: PAGE_LIMIT,
          dirs_limit: PAGE_LIMIT,
          ...(targetSort.field ? { sort_by: targetSort.field, order: targetSort.order } : {}),
        };

        const [info, contents] = await Promise.all([
          getDirectoryById(accessToken, dirId, controller.signal),
          getDirectoryContents(accessToken, dirId, pagination, controller.signal),
        ]);

        if (
          version !== loadVersion.current ||
          !mounted.current ||
          currentDirectory.current !== dirId
        )
          return;
        setTargetDirectoryId(dirId, info.purpose);
        setDirectoryInfo(info);
        setDirectoryContents(contents);
        setAllSubdirectories(contents.subdirectories);
        setAllFiles(contents.files);
        setFilesCursor(contents.next_files_cursor);
        setDirsCursor(contents.next_dirs_cursor);
        setHasMoreFiles(!!contents.next_files_cursor);
        setHasMoreDirs(!!contents.next_dirs_cursor);

        // Определяем, является ли директория общей (по данным с бэка)
        const shared = info.shared_directory_id != null;
        setIsDirectlyShared(checkIsShared(dirId));

        try {
          await loadBreadcrumbs(dirId);
          if (
            version !== loadVersion.current ||
            !mounted.current ||
            currentDirectory.current !== dirId
          )
            return;
          setIsShared(shared);
          if (!isLoadingShared) {
            setCurrentSection(shared ? 'shared' : 'personal');
          }
        } catch (err) {
          setIsShared(shared);
          if (!isLoadingShared) {
            setCurrentSection(shared ? 'shared' : 'personal');
          }
          console.debug('Breadcrumbs loading failed, continuing with page render');
        }
      } catch (err) {
        if (version !== loadVersion.current || controller.signal.aborted) return;
        console.error('Failed to load directory:', err);
        const notFound = err instanceof ApiError && err.status === 404;
        if (notFound) {
          navigate('/dashboard', { replace: true });
        } else {
          setError('Не удалось загрузить содержимое директории');
        }
      } finally {
        if (version === loadVersion.current) {
          setIsSorting(false);
          if (!skipLoading) setIsLoading(false);
        }
      }
    },
    [
      accessToken,
      navigate,
      loadBreadcrumbs,
      setTargetDirectoryId,
      isLoadingShared,
      checkIsShared,
      setCurrentSection,
    ],
  );

  const sortKey = `${sort.field || 'default'}:${sort.order}`;
  const previousSort = useRef(sortKey);
  useEffect(() => {
    // Route navigation loads the destination below; never re-sort the previous folder.
    if (sortDirectoryId !== actualId) {
      previousSort.current = sortKey;
      return;
    }
    if (previousSort.current === sortKey) return;
    previousSort.current = sortKey;
    if (actualId) void loadDirectory(actualId, true);
  }, [sortKey, sortDirectoryId, actualId, loadDirectory]);
  useEffect(
    () => () => {
      directoryRequest.current?.abort();
      moreRequests.current.forEach((request) => request.abort());
    },
    [],
  );
  const changeSort = (value: DirectorySortState) => {
    if (!sortDirectoryId || (value.field === sort.field && value.order === sort.order)) return;
    ++loadVersion.current;
    setIsSorting(true);
    setHasMoreDirs(false);
    setHasMoreFiles(false);
    setDirsCursor(undefined);
    setFilesCursor(undefined);
    setDirectorySort(sortDirectoryId, value);
  };

  // --- Обработчик навигации по breadcrumbs ---
  // Просто переходим на URL — Effect 2 подхватит и загрузит директорию
  const handleBreadcrumbClick = useCallback(
    (crumbId: string) => {
      navigate(`/directories/${crumbId}`);
    },
    [navigate],
  );

  // --- Эффект 1: Обработка 'personal' ID (только редирект, без загрузки) ---
  useEffect(() => {
    if (redirectDone.current || !accessToken) return;

    if (id === 'personal') {
      if (personalStorageId && personalStorageId !== 'personal') {
        redirectDone.current = true;
        navigate(`/directories/${personalStorageId}`, { replace: true });
      }
    } else if (id) {
      redirectDone.current = true;
    }
  }, [id, personalStorageId, accessToken, navigate]);

  // --- Эффект 2: Обновление при изменении ID в URL ---
  useEffect(() => {
    if (id && id !== 'personal' && id !== actualId && accessToken) {
      const prevId = actualId;
      setActualId(id);

      // Определяем раздел до начала загрузки, чтобы сайдбар не моргал
      if (id === personalStorageId) {
        setCurrentSection('personal');
      } else if (prevId && currentSection) {
        setCurrentSection(currentSection);
      }

      loadDirectory(id);
    }
  }, [
    id,
    actualId,
    accessToken,
    loadDirectory,
    personalStorageId,
    currentSection,
    setCurrentSection,
  ]);

  // Эффект 3: Когда список общих директорий загрузился,
  // обновляем isDirectlyShared (checkIsShared мог вернуть false,
  // если список общих директорий ещё не загрузился).
  // Хлебные крошки и isShared уже корректны — они приходят с бэка
  // и не зависят от isLoadingShared.
  useEffect(() => {
    if (!isLoadingShared && actualId && accessToken && directoryInfo) {
      setIsDirectlyShared(checkIsShared(actualId));
      const shared = directoryInfo.shared_directory_id != null;
      if (shared !== isShared) setIsShared(shared);
      setCurrentSection(shared ? 'shared' : 'personal');
    }
  }, [
    isLoadingShared,
    actualId,
    accessToken,
    directoryInfo,
    user?.id,
    checkIsShared,
    isShared,
    setCurrentSection,
  ]);

  // --- Эффект 4: Обновляем DnD target при изменении actualId ---
  useEffect(() => {
    if (actualId) {
      setTargetDirectoryId(actualId);
    }
  }, [actualId, setTargetDirectoryId]);

  // Эффект 5: Регистрируем callback для обновления после загрузки через DnD
  useEffect(() => {
    setOnUploadComplete(() => {
      if (actualId) {
        loadDirectory(actualId);
      }
    });

    return () => {
      setOnUploadComplete(null);
    };
  }, [actualId, loadDirectory, setOnUploadComplete]);

  // Эффект 6: Очищаем DnD target при размонтировании
  useEffect(() => {
    return () => {
      setTargetDirectoryId(null);
      setOnUploadComplete(null);
    };
  }, [setTargetDirectoryId, setOnUploadComplete]);

  // Эффект 7: Обработка возврата из просмотра файла
  useEffect(() => {
    if (!accessToken || !id) return;

    const state = location.state as { fromFile?: boolean; directoryId?: string } | null;

    if (state?.fromFile && state?.directoryId) {
      // Сбрасываем state, чтобы при обновлении страницы не было проблем
      navigate(location.pathname, { replace: true, state: {} });

      // Если ID из state отличается от текущего в URL — загружаем его.
      // Если совпадает — Effect 2 уже загрузит директорию при монтировании.
      if (state.directoryId !== id) {
        loadDirectory(state.directoryId);
      }
    }
  }, [accessToken, id, location.state, location.pathname, navigate, loadDirectory]);

  useEffect(() => {
    localStorage.setItem('directoryViewMode', viewMode);
  }, [viewMode]);

  const isPersonal = useMemo(() => directoryInfo?.type === 'root', [directoryInfo]);
  const isOwner = useMemo(() => directoryInfo?.owner_id === user?.id, [directoryInfo, user]);
  const perms = useMemo(() => directoryInfo?.permissions, [directoryInfo]);

  const isSharedDirectory = useMemo(() => {
    return !isPersonal && (isDirectlyShared || directoryInfo?.shared_directory_id != null);
  }, [isDirectlyShared, isPersonal, directoryInfo]);

  // Сбрасываем при уходе со страницы
  useEffect(() => {
    return () => setCurrentSection(null);
  }, [setCurrentSection]);

  // Фильтруем папки: в личном хранилище скрываем общие директории
  const filteredSubdirectories = useMemo(() => {
    if (isPersonal) {
      return allSubdirectories.filter((folder) => !checkIsShared(folder.id));
    }
    return allSubdirectories;
  }, [allSubdirectories, isPersonal, checkIsShared]);

  const formattedFiles = useMemo(() => {
    return allFiles.map((f) => ({
      id: f.id,
      ownerId: f.owner_id,
      name: f.filename,
      coverUrl: f.cover_url,
      date: formatDate(f.updated_at),
      dates: { createdAt: f.created_at, updatedAt: f.updated_at },
      size: formatFileSize(f.size),
      type: resolveFileIconType(f.mime_type, f.extension),
      mime: f.mime_type,
      isFavorite: isFavorite(f.id),
      has_share_links: f.has_share_links,
    }));
  }, [allFiles, isFavorite]);

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
  }, []);

  const handleFilesDrop = useCallback(
    (files: FileList | File[]) => {
      if (!accessToken || !actualId) return;
      setIsUploadModalOpen(false);
      const allowed = filterMediaFiles(files, directoryInfo?.purpose);
      if (allowed.length) addUploadTasks(allowed, actualId, { toFavorites: false });
    },
    [accessToken, actualId, addUploadTasks, directoryInfo?.purpose],
  );

  const handleCreateFolder = useCallback(async () => {
    if (!newFolderName.trim() || !accessToken || !actualId || isCreatingFolder) return;

    setIsCreatingFolder(true);
    try {
      await createDirectory(accessToken, {
        name: newFolderName.trim(),
        parent_id: actualId,
        shared: false,
      });

      await loadDirectory(actualId, true);
      setIsCreateFolderModalOpen(false);
      setNewFolderName('');
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 409
          ? 'Папка с таким именем уже существует'
          : err instanceof ApiError
            ? err.message
            : 'Не удалось создать папку';
      showToast(message, 'error');
    } finally {
      setIsCreatingFolder(false);
    }
  }, [newFolderName, accessToken, actualId, isCreatingFolder, loadDirectory, showToast]);

  const handleDeleteFile = useCallback(
    async (fileId: string) => {
      if (!accessToken || !actualId) return;
      const file = allFiles.find((f) => f.id === fileId);

      try {
        await softDeleteFile(accessToken, fileId);
        refreshUser();
        await loadDirectory(actualId, true);
        const name = file?.filename || 'Файл';
        let undoing = false;
        showToast(`«${name}» перемещён в корзину`, 'undo', 'Отменить', async () => {
          if (undoing) return;
          undoing = true;
          try {
            await restoreFile(accessToken, fileId);
            if (actualId) await loadDirectory(actualId, true);
          } catch (err) {
            console.error('Failed to restore file:', err);
          }
        });
      } catch (err) {
        console.error('Failed to delete file:', err);
        setError('Не удалось удалить файл');
      }
    },
    [accessToken, actualId, allFiles, loadDirectory, refreshUser, showToast],
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      if (!accessToken || !actualId) return;
      const folder = filteredSubdirectories.find((f) => f.id === folderId);

      try {
        await softDeleteDirectory(accessToken, folderId);
        refreshUser();
        await loadDirectory(actualId, true);
        const name = folder?.name || 'Папка';
        let undoing = false;
        showToast(`«${name}» перемещена в корзину`, 'undo', 'Отменить', async () => {
          if (undoing) return;
          undoing = true;
          try {
            await restoreDirectory(accessToken, folderId);
            if (actualId) await loadDirectory(actualId, true);
          } catch (err) {
            console.error('Failed to restore folder:', err);
          }
        });
      } catch (err) {
        console.error('Failed to delete folder:', err);
        setError('Не удалось удалить папку');
      }
    },
    [accessToken, actualId, filteredSubdirectories, loadDirectory, refreshUser, showToast],
  );

  const handleToggleFavorite = useCallback(
    async (fileId: string) => {
      const file = allFiles.find((f) => f.id === fileId);
      try {
        const wasAdded = await toggleFavorite(fileId);
        const name = file?.filename || 'Файл';
        let undoing = false;
        showToast(
          `«${name}» ${wasAdded ? 'добавлен в избранное' : 'удалён из избранного'}`,
          'favorite',
          'Отменить',
          async () => {
            if (undoing) return;
            undoing = true;
            try {
              await toggleFavorite(fileId);
            } catch (err) {
              console.error('Failed to undo favorite:', err);
            }
          },
        );
      } catch (err) {
        console.error('Failed to toggle favorite:', err);
        setError('Не удалось обновить избранное');
      }
    },
    [allFiles, toggleFavorite, showToast],
  );

  const handleDownload = useCallback(
    async (fileId: string) => {
      if (!accessToken) return;
      const file = allFiles.find((f) => f.id === fileId);
      if (!file) return;

      try {
        const { url } = await getFileContentUrl(accessToken, fileId);
        const response = await fetch(url);
        if (!response.ok) throw new Error('Не удалось скачать файл');
        saveExplorerDownload(await response.blob(), file.filename);
      } catch (err) {
        console.error('Ошибка скачивания:', err);
        showToast('Не удалось скачать файл', 'error');
      }
    },
    [accessToken, allFiles, showToast],
  );

  const handleConvert = useCallback(
    (fileId: string) => {
      const file = allFiles.find((f) => f.id === fileId);
      if (!file) return;
      setConvertFileData({
        id: file.id,
        filename: file.filename,
        mimeType: file.mime_type,
        extension: file.extension,
      });
    },
    [allFiles],
  );

  useOnFileConverted(
    useCallback(
      (result: ConversionResponse, signal: AbortSignal) => {
        if (!accessToken || !actualId) return;
        void getFileMetadata(accessToken, result.result_file_id, signal)
          .then((file) => {
            if (signal.aborted || file.directory_id !== actualId) return;
            void loadDirectory(actualId, true);
          })
          .catch(() => {});
      },
      [accessToken, actualId, loadDirectory],
    ),
  );

  const loadMoreDirs = useCallback(() => {
    if (!accessToken || !actualId || !dirsCursor || isLoadingMoreDirs || isSorting) return;
    const version = loadVersion.current;
    const controller = new AbortController();
    moreRequests.current.add(controller);
    setIsLoadingMoreDirs(true);
    getDirectoryContents(
      accessToken,
      actualId,
      {
        ...sortParams,
        dirs_limit: PAGE_LIMIT,
        dirs_cursor: dirsCursor,
      },
      controller.signal,
    )
      .then((c) => {
        if (version !== loadVersion.current) return false;
        setAllSubdirectories((p) => [
          ...p,
          ...c.subdirectories.filter((item) => !p.some((old) => old.id === item.id)),
        ]);
        setDirsCursor(c.next_dirs_cursor);
        setHasMoreDirs(!!c.next_dirs_cursor);
      })
      .catch((e) => {
        if (!controller.signal.aborted) console.error('loadMoreDirs', e);
      })
      .finally(() => {
        moreRequests.current.delete(controller);
        if (version === loadVersion.current) setIsLoadingMoreDirs(false);
      });
  }, [accessToken, actualId, dirsCursor, isLoadingMoreDirs, isSorting, sortParams]);

  const loadMoreFiles = useCallback(async () => {
    if (!accessToken || !actualId || !filesCursor || isLoadingMoreFiles || isSorting) return false;
    const version = loadVersion.current;
    const controller = new AbortController();
    moreRequests.current.add(controller);
    setIsLoadingMoreFiles(true);
    return getDirectoryContents(
      accessToken,
      actualId,
      {
        ...sortParams,
        files_limit: PAGE_LIMIT,
        files_cursor: filesCursor,
      },
      controller.signal,
    )
      .then((c) => {
        if (version !== loadVersion.current) return false;
        setAllFiles((p) => [
          ...p,
          ...c.files.filter((item) => !p.some((old) => old.id === item.id)),
        ]);
        setFilesCursor(c.next_files_cursor);
        setHasMoreFiles(!!c.next_files_cursor);
        return true;
      })
      .catch((e) => {
        if (!controller.signal.aborted) console.error('loadMoreFiles', e);
        return false;
      })
      .finally(() => {
        moreRequests.current.delete(controller);
        if (version === loadVersion.current) setIsLoadingMoreFiles(false);
      });
  }, [accessToken, actualId, filesCursor, isLoadingMoreFiles, isSorting, sortParams]);

  const { sentinelRef: dirsSentinelRef } = useInfiniteScroll(
    loadMoreDirs,
    hasMoreDirs && !isLoadingMoreDirs && !!dirsCursor,
  );
  const { sentinelRef: filesSentinelRef } = useInfiniteScroll(
    loadMoreFiles,
    hasMoreFiles && !isLoadingMoreFiles && !!filesCursor,
  );
  const handleRenameFile = useCallback(
    async (newName: string) => {
      if (!accessToken || !renameState || !actualId) return;
      const oldName = renameState.name;
      await renameFile(accessToken, renameState.id, newName);
      showToast(`Файл «${oldName}» переименован в «${newName}»`, 'success');
      await loadDirectory(actualId, true);
    },
    [accessToken, renameState, actualId, loadDirectory, showToast],
  );

  const handleRenameFolder = useCallback(
    async (newName: string) => {
      if (!accessToken || !renameState || !actualId) return;
      const oldName = renameState.name;
      await renameDirectory(accessToken, renameState.id, newName);
      showToast(`Папка «${oldName}» переименована в «${newName}»`, 'success');
      await loadDirectory(actualId, true);
    },
    [accessToken, renameState, actualId, loadDirectory, showToast],
  );

  const handleMoveFile = useCallback(
    (fileId: string, fromViewer = false) => {
      const file = allFiles.find((f) => f.id === fileId);
      if (file) {
        setMoveFileId(fileId);
        setMoveFileName(file.filename);
        setMoveItemType('file');
        setMoveFromViewer(fromViewer);
        setIsMoveModalOpen(true);
      }
    },
    [allFiles],
  );

  const handleMoveComplete = useCallback(
    async (itemId: string, itemName: string, fromDirectoryId: string) => {
      if (!accessToken) return;
      let undoing = false;
      const itemLabel = moveItemType === 'directory' ? 'Папка' : 'Файл';
      showToast(`${itemLabel} «${itemName}» перемещён`, 'move', 'Отменить', async () => {
        if (undoing || isUndoingRef.current || !accessToken) return;
        undoing = true;
        isUndoingRef.current = true;
        try {
          if (moveItemType === 'directory') {
            await updateDirectory(accessToken, itemId, { parent_id: fromDirectoryId });
          } else {
            await moveFile(accessToken, itemId, fromDirectoryId, {
              renameOnConflict: true,
              filename: itemName,
            });
          }
          if (actualId) await loadDirectory(actualId, true);
          showToast(`${itemLabel} «${itemName}» возвращён`, 'success');
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Не удалось отменить перемещение';
          showToast(message, 'error');
        } finally {
          isUndoingRef.current = false;
        }
      });

      if (actualId) {
        await loadDirectory(actualId, true);
      }
    },
    [actualId, accessToken, loadDirectory, showToast, moveItemType],
  );

  const handleMoveDirectory = useCallback(
    (dirId: string) => {
      const folder = allSubdirectories.find((d) => d.id === dirId);
      if (folder) {
        setMoveFileId(dirId);
        setMoveFileName(folder.name);
        setMoveItemType('directory');
        setMoveFromViewer(false);
        setIsMoveModalOpen(true);
      }
    },
    [allSubdirectories],
  );

  const explorerItems: ExplorerEntry[] = [
    ...filteredSubdirectories.map(
      (folder): ExplorerEntry => ({
        id: folder.id,
        name: folder.name,
        purpose: folder.purpose ?? 'general',
        kind: 'directory',
      }),
    ),
    ...allFiles.map(
      (file): ExplorerEntry => ({
        id: file.id,
        name: file.filename,
        mime: file.mime_type,
        kind: 'file',
        size: file.size,
      }),
    ),
  ];
  const entriesByKey = new Map(explorerItems.map((entry) => [explorerKey(entry), entry]));
  const explorerKeys = Array.from(entriesByKey.keys());
  const selection = useExplorerSelection(id ?? '', explorerKeys);
  const matchKey = useDirectorySearch(
    directoryInfo?.id === id ? location.pathname : '',
    allFiles,
    selection,
    filesCursor,
    loadMoreFiles,
    isLoading || isSorting || isLoadingMoreFiles,
  );
  const selectedItems = explorerItems.filter((item) => selection.selected.has(explorerKey(item)));
  const [selectionMenu, setSelectionMenu] = useState<MenuPoint>();
  const [batchModal, setBatchModal] = useState<'move' | 'trash'>();
  const [batchBusy, setBatchBusy] = useState(false);
  const liveCounts = useRef({ files: 0, folders: 0 });
  liveCounts.current = { files: allFiles.length, folders: allSubdirectories.length };
  useLiveDirectory(
    sortDirectoryId,
    accessToken,
    directoryInfo?.id === sortDirectoryId
      ? (directoryInfo?.shared_directory_id ?? 'personal')
      : undefined,
    async (signal) => {
      const dir = sortDirectoryId;
      if (!dir || !accessToken || actualId !== dir) return true;
      if (isLoading || isSorting || moreRequests.current.size || batchBusy) return false;
      const version = loadVersion.current;
      const counts = liveCounts.current;
      const stale = () =>
        signal.aborted || currentDirectory.current !== dir || version !== loadVersion.current;
      try {
        const [info, contents] = await Promise.all([
          getDirectoryById(accessToken, dir, signal),
          readDirectoryWindow(
            accessToken,
            dir,
            sortParams,
            PAGE_LIMIT,
            counts.files,
            counts.folders,
            signal,
            [
              ...Array.from(selection.selected),
              ...(renameState ? [renameState.type + ':' + renameState.id] : []),
            ],
          ),
        ]);
        if (stale()) return signal.aborted;
        if (
          moreRequests.current.size ||
          counts.files !== liveCounts.current.files ||
          counts.folders !== liveCounts.current.folders
        )
          return false;
        setDirectoryInfo(info);
        setDirectoryContents(contents);
        setAllFiles(contents.files);
        setAllSubdirectories(contents.subdirectories);
        setFilesCursor(contents.next_files_cursor);
        setDirsCursor(contents.next_dirs_cursor);
        setHasMoreFiles(!!contents.next_files_cursor);
        setHasMoreDirs(!!contents.next_dirs_cursor);
        setError(null);
        const keys = new Set([
          ...contents.files.map((f) => 'file:' + f.id),
          ...contents.subdirectories.map((d) => 'directory:' + d.id),
        ]);
        selection.setSelected((old) =>
          Array.from(old).every((k) => keys.has(k))
            ? old
            : new Set(Array.from(old).filter((k) => keys.has(k))),
        );
        setRenameState((old) =>
          old && info.permissions?.rename !== false && keys.has(old.type + ':' + old.id)
            ? old
            : null,
        );
        if (info.permissions?.upload === false) setIsUploadModalOpen(false);
        if (info.permissions?.create_folder === false) setIsCreateFolderModalOpen(false);
        if (info.permissions?.delete === false)
          setBatchModal((old) => (old === 'trash' ? undefined : old));
        void loadBreadcrumbs(dir);
        return true;
      } catch (err) {
        if (stale()) return signal.aborted;
        if (!(err instanceof ApiError) || ![403, 404].includes(err.status)) throw err;
        ++loadVersion.current;
        ++breadcrumbLoadIdRef.current;
        moreRequests.current.forEach((request) => request.abort());
        setDirectoryContents(null);
        setDirectoryInfo(null);
        setAllFiles([]);
        setAllSubdirectories([]);
        setBreadcrumbs([]);
        setTargetDirectoryId(null);
        navigate('/directories', { replace: true });
        return true;
      }
    },
  );
  const archiveController = useRef<AbortController | undefined>(undefined);
  const activeScope = useRef(0);

  useEffect(() => {
    setBatchModal(undefined);
    setSelectionMenu(undefined);
    setBatchBusy(false);
    const scope = activeScope.current;
    return () => {
      activeScope.current = scope + 1;
      archiveController.current?.abort();
      archiveController.current = undefined;
    };
  }, [id]);

  const closeBatchModal = useCallback(() => setBatchModal(undefined), []);
  function canMoveItem(item: ExplorerEntry) {
    if (item.kind === 'file') return !!perms?.delete;
    const folder = filteredSubdirectories.find((candidate) => candidate.id === item.id);
    return (
      !!folder &&
      !folder.is_music_root &&
      !folder.is_photo_root &&
      !folder.is_video_root &&
      (folder.permissions?.delete ?? !!perms?.delete)
    );
  }
  const canMoveSelected = selectedItems.length > 0 && selectedItems.every(canMoveItem);
  const canTrashSelected =
    canMoveSelected &&
    selectedItems.every(
      (item) => item.kind === 'file' || (!isLoadingShared && !checkIsShared(item.id)),
    );
  const canDownloadSelected =
    selectedItems.length > 0 &&
    selectedItems.every((item) => {
      if (item.kind === 'file') return !!perms?.download;
      const folder = filteredSubdirectories.find((candidate) => candidate.id === item.id);
      return folder?.permissions?.download ?? !!perms?.download;
    });

  async function mutateSelected(
    action: 'move' | 'trash',
    destination?: string,
    entries = selectedItems,
  ) {
    if (
      !accessToken ||
      !actualId ||
      batchBusy ||
      (action === 'move'
        ? !entries.length || !entries.every(canMoveItem) || !destination
        : !canTrashSelected)
    ) {
      return;
    }
    setBatchBusy(true);
    const scope = activeScope.current;
    try {
      const outcome = await runExplorerBatch(
        accessToken,
        entries,
        action === 'move' && destination ? { kind: 'move', destination } : { kind: 'trash' },
      );
      const { succeeded, errors } = outcome;
      if (succeeded.size && action === 'trash') void refreshUser();
      const completed = entries.filter((item) => succeeded.has(explorerKey(item)));
      let undoing = false;
      const undo = async () => {
        const auth = useAuthStore.getState();
        if (undoing || !auth.accessToken || auth.user?.id !== user?.id) return;
        undoing = true;
        const reversed = await runExplorerBatch(
          auth.accessToken,
          completed,
          action === 'move'
            ? { kind: 'move', destination: actualId, restoreNames: true }
            : { kind: 'restore' },
        );
        if (action === 'trash' && reversed.succeeded.size) void refreshUser();
        if (activeScope.current === scope && reversed.succeeded.size) {
          void loadDirectory(actualId, true);
        }
        showToast(
          describeExplorerBatch('Отменено', reversed),
          reversed.errors.size ? 'error' : 'success',
        );
      };
      showToast(
        describeExplorerBatch(action === 'move' ? 'Перемещено' : 'Отправлено в корзину', outcome),
        errors.size ? 'error' : 'success',
        completed.length ? 'Отменить' : undefined,
        completed.length ? undo : undefined,
      );
      if (activeScope.current !== scope) return;
      selection.setSelected(
        (previous) => new Set([...previous].filter((key) => !succeeded.has(key))),
      );
      if (succeeded.size) {
        setAllFiles((files) => files.filter((file) => !succeeded.has('file:' + file.id)));
        setAllSubdirectories((folders) =>
          folders.filter((folder) => !succeeded.has('directory:' + folder.id)),
        );
      }
    } finally {
      if (activeScope.current === scope) {
        setBatchBusy(false);
        setBatchModal(undefined);
      }
    }
  }

  async function downloadSelected() {
    if (!accessToken || batchBusy || !canDownloadSelected) return;
    setBatchBusy(true);
    const scope = activeScope.current;
    const controller = new AbortController();
    if (selectedItems.length !== 1 || selectedItems[0].kind !== 'file') {
      archiveController.current = controller;
    }
    try {
      if (selectedItems.length === 1 && selectedItems[0].kind === 'file') {
        await handleDownload(selectedItems[0].id);
      } else {
        await downloadExplorerArchive(accessToken, selectedItems, controller.signal);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        showToast(err instanceof Error ? err.message : 'Не удалось скачать архив', 'error');
      }
    } finally {
      if (archiveController.current === controller) archiveController.current = undefined;
      if (activeScope.current === scope) setBatchBusy(false);
    }
  }

  const renderBreadcrumbs = () => {
    if (isLoadingShared) {
      return (
        <div className="flex items-center gap-2 text-sm text-theme-muted">
          <span>Загрузка...</span>
        </div>
      );
    }

    if (breadcrumbs.length === 0) {
      return null;
    }

    return (
      <nav className="flex items-center gap-1 text-sm min-w-0 flex-wrap" aria-label="Breadcrumb">
        {breadcrumbs.map((crumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          const isFirst = index === 0;

          return (
            <React.Fragment key={crumb.id}>
              {!isFirst && <ChevronRight size={14} className="text-theme-muted shrink-0" />}
              {isLast ? (
                <span className={crumb.isRoot || crumb.isShared ? 'min-w-0' : ''}>
                  {crumb.isRoot ? (
                    <span className="flex items-center gap-1 truncate max-w-full sm:max-w-[200px]">
                      <Home size={14} className="shrink-0" />
                      <span className="truncate">{crumb.name}</span>
                    </span>
                  ) : crumb.isShared ? (
                    <span className="flex items-center gap-1 truncate max-w-[120px] sm:max-w-[200px]">
                      <Users size={14} className="text-brand shrink-0" />
                      <span className="truncate">{crumb.name}</span>
                    </span>
                  ) : (
                    <span className="text-theme-primary font-medium truncate max-w-[120px] sm:max-w-[200px] block">
                      {crumb.name}
                    </span>
                  )}
                </span>
              ) : (
                <button
                  onClick={() => handleBreadcrumbClick(crumb.id)}
                  disabled={isLoading}
                  className={`text-theme-secondary transition-colors truncate max-w-[100px] sm:max-w-[150px] ${isLoading ? 'cursor-not-allowed opacity-50' : 'hover:text-brand cursor-pointer'}`}
                >
                  {crumb.isRoot ? (
                    <span className="flex items-center gap-1 min-w-0">
                      <Home size={14} className="shrink-0" />
                      <span className="truncate">{crumb.name}</span>
                    </span>
                  ) : crumb.isShared ? (
                    <span className="flex items-center gap-1 min-w-0">
                      <Users size={14} className="shrink-0" />
                      <span className="truncate">{crumb.name}</span>
                    </span>
                  ) : (
                    crumb.name
                  )}
                </button>
              )}
            </React.Fragment>
          );
        })}
      </nav>
    );
  };

  if (isLoading || isLoadingShared) {
    return (
      <div className="flex items-center justify-center py-20">
        <SEOHead title="Загрузка..." description="Загрузка содержимого директории..." />
        <div className="w-8 h-8 border-4 border-brand border-t-transparent rounded-[50%] animate-spin" />
      </div>
    );
  }

  if (error || !directoryContents) {
    return (
      <div className="py-12 text-center">
        <SEOHead title="Директория не найдена" description={error || 'Директория не найдена'} />
        <p className="text-theme-secondary">{error || 'Директория не найдена'}</p>
        <Button variant="secondary" onClick={() => navigate('/dashboard')} className="mt-4">
          Вернуться на дашборд
        </Button>
      </div>
    );
  }

  const isEmpty =
    filteredSubdirectories.length === 0 && allFiles.length === 0 && !hasMoreDirs && !hasMoreFiles;
  const isSharedRootDirectory = isDirectlyShared;

  const isVideoDirectory = directoryInfo?.purpose === 'video';
  const isPhotoDirectory = directoryInfo?.purpose === 'image';
  const isAudioDirectory = directoryInfo?.purpose === 'audio';
  const firstTrack = isAudioDirectory
    ? allFiles.find((file) => file.mime_type.startsWith('audio/'))
    : undefined;
  const startTrack = async (fileId: string, toggle: boolean) => {
    if (!accessToken || !actualId || !isAudioDirectory) return;
    const file = allFiles.find(
      (entry) => entry.id === fileId && entry.mime_type.startsWith('audio/'),
    );
    if (!file) return;
    playbackRequest.current?.abort();
    if (useAudioPlayback.getState().track?.id === file.id) {
      if (toggle) toggleTrack();
      else resumeTrack();
      return;
    }
    const controller = new AbortController();
    playbackRequest.current = controller;
    try {
      const { url } = await getFileContentUrl(accessToken, file.id, controller.signal);
      if (controller.signal.aborted) return;
      playTrack({
        id: file.id,
        src: url,
        name: file.filename,
        cover: file.cover_url ?? directoryContents.cover_url,
        directoryId: actualId,
        collection: directoryContents.name,
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        showToast(error instanceof Error ? error.message : 'Не удалось запустить трек', 'error');
      }
    }
  };
  const createFolderLabel = isAudioDirectory || isVideoDirectory ? 'Новый плейлист' : 'Новая папка';
  const DirectoryIcon = isVideoDirectory
    ? Film
    : isAudioDirectory
      ? Music
      : isPhotoDirectory
        ? Images
        : Folder;
  const changeCover = async (photo?: globalThis.File) => {
    if (!accessToken || !actualId || !coverTarget) return;
    setIsSavingCover(true);
    try {
      if (photo) {
        await setDirectoryCover(accessToken, coverTarget.id, photo);
      } else {
        await removeDirectoryCover(accessToken, coverTarget.id);
      }
      await loadDirectory(actualId, true);
      setCoverTarget(undefined);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Не удалось сохранить обложку', 'error');
    } finally {
      setIsSavingCover(false);
    }
  };
  const titleName = isPersonal ? 'Личное хранилище' : directoryContents.name;

  const renderFolder = (folder: Directory) =>
    isVideoDirectory || isAudioDirectory || isPhotoDirectory || viewMode === 'grid' ? (
      <FolderGridItem
        videoDate={isVideoDirectory ? folder.updated_at : undefined}
        videoCount={folder.purpose === 'video' ? folder.files_count : undefined}
        showProperties
        onTransfer={
          folder.owner_id === user?.id &&
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root
            ? () => setTransfer({ kind: 'directory', id: folder.id, name: folder.name })
            : undefined
        }
        key={folder.id}
        id={folder.id}
        sizeBytes={folder.size_bytes}
        name={folder.name}
        coverUrl={folder.cover_url}
        isMusicRoot={folder.is_music_root}
        isPhotoFolder={folder.purpose === 'image'}
        isPlaylist={folder.purpose === 'audio' && !folder.is_music_root}
        onCover={
          folder.purpose === 'audio' && (folder.permissions?.upload ?? perms?.upload)
            ? () => setCoverTarget({ id: folder.id, url: folder.cover_url })
            : undefined
        }
        to={`/directories/${folder.id}`}
        hasShareLinks={folder.has_share_links}
        onRename={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.rename ?? perms?.rename)
            ? (id: string) => {
                const f = filteredSubdirectories.find((d) => d.id === id);
                if (f) setRenameState({ id: f.id, name: f.name, type: 'directory' });
              }
            : undefined
        }
        onMove={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.delete ?? perms?.delete)
            ? handleMoveDirectory
            : undefined
        }
        onDelete={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.delete ?? perms?.delete) &&
          !checkIsShared(folder.id)
            ? handleDeleteFolder
            : undefined
        }
        onShare={
          folder.is_music_root
            ? undefined
            : (id) => {
                const f = filteredSubdirectories.find((d) => d.id === id);
                if (f)
                  setShareModalState({
                    itemId: f.id,
                    itemName: f.name,
                    itemType: 'directory',
                  });
              }
        }
      />
    ) : (
      <FolderItem
        isVideoFolder={folder.purpose === 'video'}
        dates={
          !isAudioDirectory && !isPhotoDirectory
            ? { createdAt: folder.created_at, updatedAt: folder.updated_at }
            : undefined
        }
        showProperties
        onTransfer={
          folder.owner_id === user?.id &&
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root
            ? () => setTransfer({ kind: 'directory', id: folder.id, name: folder.name })
            : undefined
        }
        key={folder.id}
        id={folder.id}
        name={folder.name}
        coverUrl={folder.cover_url}
        isMusicRoot={folder.is_music_root}
        isPhotoFolder={folder.purpose === 'image'}
        isPlaylist={folder.purpose === 'audio' && !folder.is_music_root}
        onCover={
          folder.purpose === 'audio' && (folder.permissions?.upload ?? perms?.upload)
            ? () => setCoverTarget({ id: folder.id, url: folder.cover_url })
            : undefined
        }
        sizeBytes={folder.size_bytes}
        to={`/directories/${folder.id}`}
        hasShareLinks={folder.has_share_links}
        onRename={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.rename ?? perms?.rename)
            ? (id: string) => {
                const f = filteredSubdirectories.find((d) => d.id === id);
                if (f) setRenameState({ id: f.id, name: f.name, type: 'directory' });
              }
            : undefined
        }
        onMove={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.delete ?? perms?.delete)
            ? handleMoveDirectory
            : undefined
        }
        onDelete={
          !folder.is_music_root &&
          !folder.is_photo_root &&
          !folder.is_video_root &&
          (folder.permissions?.delete ?? perms?.delete) &&
          !checkIsShared(folder.id)
            ? handleDeleteFolder
            : undefined
        }
        onShare={
          folder.is_music_root
            ? undefined
            : (id) => {
                const f = filteredSubdirectories.find((d) => d.id === id);
                if (f)
                  setShareModalState({
                    itemId: f.id,
                    itemName: f.name,
                    itemType: 'directory',
                  });
              }
        }
      />
    );
  const renderFile = (file: (typeof formattedFiles)[number]) =>
    isVideoDirectory || (!isAudioDirectory && viewMode === 'grid') ? (
      <FileGridItem
        videoDate={isVideoDirectory ? file.dates.createdAt : undefined}
        showProperties
        onTransfer={
          perms?.delete && file.ownerId && file.ownerId === user?.id
            ? () => setTransfer({ kind: 'file', id: file.id, name: file.name })
            : undefined
        }
        key={file.id}
        previewVersion={file.dates.updatedAt}
        id={file.id}
        name={file.name}
        coverUrl={file.coverUrl ?? (isAudioDirectory ? directoryContents.cover_url : undefined)}
        size={file.size}
        type={file.type}
        to={`/files/${file.id}`}
        isFavorite={file.isFavorite}
        hasShareLinks={file.has_share_links}
        onToggleFavorite={handleToggleFavorite}
        onRename={
          perms?.rename
            ? (id: string) => {
                const f = allFiles.find((d) => d.id === id);
                if (f)
                  setRenameState({
                    id: f.id,
                    name: f.filename,
                    extension: f.extension,
                    type: 'file',
                  });
              }
            : undefined
        }
        onDelete={perms?.delete ? handleDeleteFile : undefined}
        onMove={perms?.delete ? handleMoveFile : undefined}
        onDownload={handleDownload}
        onConvert={handleConvert}
        together={
          isSharedDirectory && actualId && /^(audio|video)\//.test(file.mime)
            ? togetherAction(actualId, file.id, file.mime.startsWith('audio/'))
            : undefined
        }
        onShare={(id) => {
          const f = formattedFiles.find((d) => d.id === id);
          if (f)
            setShareModalState({
              itemId: f.id,
              itemName: f.name,
              itemType: 'file',
            });
        }}
      />
    ) : (
      <FileItem
        dates={!isAudioDirectory && !isPhotoDirectory ? file.dates : undefined}
        showProperties
        onTransfer={
          perms?.delete && file.ownerId && file.ownerId === user?.id
            ? () => setTransfer({ kind: 'file', id: file.id, name: file.name })
            : undefined
        }
        key={file.id}
        previewVersion={file.dates.updatedAt}
        id={file.id}
        name={file.name}
        coverUrl={file.coverUrl ?? (isAudioDirectory ? directoryContents.cover_url : undefined)}
        date={file.date}
        size={file.size}
        type={file.type}
        to={`/files/${file.id}`}
        onPlaybackToggle={
          isAudioDirectory && file.type === 'audio'
            ? () => void startTrack(file.id, true)
            : undefined
        }
        playbackSelected={playbackTrackId === file.id}
        playing={playbackActive && playbackTrackId === file.id}
        isFavorite={file.isFavorite}
        hasShareLinks={file.has_share_links}
        onToggleFavorite={handleToggleFavorite}
        onRename={
          perms?.rename
            ? (id: string) => {
                const f = allFiles.find((d) => d.id === id);
                if (f)
                  setRenameState({
                    id: f.id,
                    name: f.filename,
                    extension: f.extension,
                    type: 'file',
                  });
              }
            : undefined
        }
        onDelete={perms?.delete ? handleDeleteFile : undefined}
        onMove={perms?.delete ? handleMoveFile : undefined}
        onDownload={handleDownload}
        onConvert={handleConvert}
        together={
          isSharedDirectory && actualId && /^(audio|video)\//.test(file.mime)
            ? togetherAction(actualId, file.id, file.mime.startsWith('audio/'))
            : undefined
        }
        onShare={(id) => {
          const f = formattedFiles.find((d) => d.id === id);
          if (f)
            setShareModalState({
              itemId: f.id,
              itemName: f.name,
              itemType: 'file',
            });
        }}
      />
    );

  function renderExplorerItem(
    kind: ExplorerEntry['kind'],
    itemId: string,
    content: React.ReactNode,
    mode = viewMode,
  ) {
    const key = kind + ':' + itemId;
    return (
      <ExplorerSelectionItem
        key={key}
        itemKey={key}
        searchMatch={matchKey === key}
        selected={selection.selected.has(key)}
        focused={selection.focused === key}
        viewMode={mode}
        dropId={kind === 'directory' ? itemId : undefined}
        dropPurpose={kind === 'directory' ? entriesByKey.get(key)?.purpose : undefined}
        onPointerDown={(event) => {
          if (batchBusy || batchModal) return;
          const target = event.target as HTMLElement;
          if (!target.closest('a, [data-explorer-open]') || target.closest('button')) return;
          const item = entriesByKey.get(key);
          const entries = selection.selected.has(key) ? selectedItems : item ? [item] : [];
          if (entries.length && entries.every(canMoveItem)) {
            startDrag(
              event,
              entries,
              (entries, destination) => void mutateSelected('move', destination, entries),
            );
          }
        }}
      >
        {content}
      </ExplorerSelectionItem>
    );
  }

  const selectedFiles = selectedItems.filter((item) => item.kind === 'file');
  const allSelectedFilesFavorite =
    selectedFiles.length > 0 && selectedFiles.every((item) => isFavorite(item.id));

  async function changeSelectedFavorites() {
    if (!accessToken || batchBusy) return;
    setBatchBusy(true);
    const scope = activeScope.current;
    const remove = allSelectedFilesFavorite;
    const files = selectedFiles.filter((item) => remove || !isFavorite(item.id));
    const changeFavorite = async (item: ExplorerEntry, remove: boolean, token: string) => {
      if (remove) {
        await removeFavorite(token, item.id);
        useFavoritesStore.getState().removeFavoriteId(item.id);
      } else {
        await addFavorite(token, item.id);
        useFavoritesStore.getState().addFavoriteId(item.id);
      }
    };
    const outcome = await collectExplorerBatch(files, (item) =>
      changeFavorite(item, remove, accessToken),
    );
    const completed = files.filter((item) => outcome.succeeded.has(explorerKey(item)));
    let undoing = false;
    const undo = async () => {
      const auth = useAuthStore.getState();
      if (undoing || !auth.accessToken || auth.user?.id !== user?.id) return;
      undoing = true;
      const token = auth.accessToken;
      const reversed = await collectExplorerBatch(completed, (item) =>
        changeFavorite(item, !remove, token),
      );
      showToast(
        describeExplorerBatch('Отменено', reversed),
        reversed.errors.size ? 'error' : 'success',
      );
    };
    showToast(
      describeExplorerBatch(remove ? 'Убрано из избранного' : 'Добавлено в избранное', outcome),
      outcome.errors.size ? 'error' : 'success',
      completed.length ? 'Отменить' : undefined,
      completed.length ? undo : undefined,
    );
    if (activeScope.current === scope) setBatchBusy(false);
  }

  const explorerActions = (
    <ExplorerActions
      hideInactive
      onGroupDrag={
        canMoveSelected
          ? (event) =>
              startDrag(
                event,
                selectedItems,
                (entries, destination) => void mutateSelected('move', destination, entries),
              )
          : undefined
      }
      count={selectedItems.length}
      total={explorerKeys.length}
      busy={batchBusy}
      onSelectAll={() => selection.replace(explorerKeys)}
      onClear={selection.clear}
      menu={selectionMenu}
      closeMenu={() => setSelectionMenu(undefined)}
      actions={[
        {
          kind: 'move',
          label: 'Переместить',
          run: () => setBatchModal('move'),
          disabled: !canMoveSelected,
        },
        {
          kind: 'download',
          label: 'Скачать',
          run: () => void downloadSelected(),
          disabled: !canDownloadSelected,
        },
        {
          kind: allSelectedFilesFavorite ? 'unfavorite' : 'favorite',
          label: allSelectedFilesFavorite ? 'Убрать из избранного' : 'В избранное',
          run: () => void changeSelectedFavorites(),
          disabled: selectedFiles.length === 0,
        },
        {
          kind: 'trash',
          label: 'В корзину',
          run: () => setBatchModal('trash'),
          disabled: !canTrashSelected,
          danger: true,
        },
      ]}
    />
  );

  return (
    <ExplorerSurface
      disabled={batchBusy || !!batchModal}
      selected={selection.selected}
      onSelect={selection.select}
      onClear={selection.clear}
      onSelectAll={() => selection.replace(explorerKeys)}
      onSelectBox={selection.replace}
      onContextMenu={handleContextMenu}
      onSelectionMenu={(x, y) => setSelectionMenu({ x, y })}
    >
      <SEOHead
        title={titleName}
        description={
          isPersonal
            ? 'Ваши личные файлы и папки'
            : `Директория · ${filteredSubdirectories.length + allFiles.length} элементов`
        }
      />
      {isVideoDirectory ? (
        <div className="video-library flex items-start justify-between gap-2 mb-5">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-semibold text-theme-primary">
              {directoryInfo.is_video_root && <Film className="text-brand shrink-0" size={26} />}
              {!directoryInfo.is_video_root && (
                <button
                  type="button"
                  className="shrink-0 p-1 rounded-theme hover:bg-theme-hover"
                  aria-label="Назад к плейлистам"
                  onClick={() =>
                    directoryInfo.parent_id && !isSharedRootDirectory
                      ? navigate('/directories/' + directoryInfo.parent_id)
                      : navigate('/directories')
                  }
                >
                  <img className="light-icon" src={videoBack} alt="" />
                </button>
              )}
              <span className="truncate">{directoryInfo.is_video_root ? 'Видео' : titleName}</span>
            </h1>
            {directoryInfo.is_video_root && (
              <p className="mt-2 text-sm text-theme-muted">
                Храните видео, собирайте плейлисты и делитесь ими в SharedSpace
              </p>
            )}
          </div>
          <div className="flex gap-2 sm:gap-4 shrink-0">
            <button
              aria-label="Действия с папкой"
              aria-haspopup="menu"
              type="button"
              className={
                'p-2 rounded-xl hover:bg-theme-hover ' +
                (directoryInfo.is_video_root ? 'bg-theme-tertiary' : 'order-last')
              }
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setContextMenuPos({ x: r.right - 220, y: r.bottom + 4 });
              }}
            >
              <img
                className="light-icon"
                alt=""
                src={directoryInfo.is_video_root ? videoActions : nestedActions}
              />
            </button>
            {perms?.upload && (
              <Button
                aria-label="Добавить видео"
                className="rounded-xl px-2 sm:px-3"
                onClick={() => setIsUploadModalOpen(true)}
              >
                <Upload className="sm:hidden" size={20} />
                <span className="hidden sm:inline">Добавить видео</span>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="mb-3 space-y-6">
          {isSharedDirectory && (
            <button
              onClick={() => navigate('/directories')}
              className="inline-flex items-center gap-2 text-sm text-theme-secondary hover:text-theme-primary transition-colors"
            >
              <ArrowLeft size={16} />
              Вернуться к общим директориям
            </button>
          )}

          <div className="flex flex-col md:flex-row md:flex-wrap md:items-start justify-between gap-4">
            <div className="min-w-0 w-full md:flex-1 md:min-w-[250px]">
              <h1 className="text-2xl font-semibold text-theme-primary flex items-center gap-2 min-w-0">
                <DirectoryIcon size={28} className="text-brand shrink-0" />
                <span className="truncate min-w-0">{titleName}</span>
                {isSharedDirectory && (
                  <span className="text-xs font-medium px-2 py-0.5 bg-brand/10 text-brand rounded-theme">
                    Общая
                  </span>
                )}
              </h1>
              <p className="text-sm text-theme-muted mt-0.5">
                {isPersonal
                  ? 'Ваши личные файлы и папки'
                  : isSharedDirectory
                    ? isOwner
                      ? 'Ваша общая директория'
                      : 'Общая директория, доступная вам'
                    : isOwner
                      ? 'Ваша директория'
                      : 'Доступная директория'}
              </p>
              <div className="mt-2">{renderBreadcrumbs()}</div>
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap justify-end md:justify-start md:shrink-0">
              {perms?.upload && (
                <button
                  type="button"
                  aria-label="Загрузить"
                  onClick={() => setIsUploadModalOpen(true)}
                  className="snow-button inline-flex items-center gap-2 max-md:min-h-11 max-md:min-w-11 max-sm:size-11 max-sm:justify-center max-sm:p-0 px-4 py-2 bg-brand text-theme-on-brand rounded-theme hover:bg-brand-hover transition-colors text-sm font-medium"
                >
                  <Upload size={16} />
                  <span className="hidden sm:inline">Загрузить</span>
                </button>
              )}
              {perms?.create_folder && (
                <button
                  type="button"
                  aria-label={createFolderLabel}
                  onClick={() => setIsCreateFolderModalOpen(true)}
                  className="snow-button inline-flex items-center gap-2 max-md:min-h-11 max-md:min-w-11 max-sm:size-11 max-sm:justify-center max-sm:p-0 px-4 py-2 border border-theme bg-theme-secondary text-theme-secondary hover:text-theme-primary hover:bg-theme-hover rounded-theme transition-colors text-sm font-medium"
                >
                  <FolderPlus size={16} />
                  <span className="hidden sm:inline">{createFolderLabel}</span>
                </button>
              )}
              {(isPhotoDirectory || isVideoDirectory) && perms?.create_link && actualId && (
                <button
                  type="button"
                  aria-label={isVideoDirectory ? 'Поделиться плейлистом' : 'Поделиться галереей'}
                  className="snow-button inline-flex items-center gap-2 max-sm:size-11 max-sm:justify-center max-sm:p-0 px-4 py-2 border border-theme bg-theme-secondary text-theme-secondary hover:text-theme-primary hover:bg-theme-hover rounded-theme transition-colors text-sm font-medium"
                  onClick={() =>
                    setShareModalState({
                      itemId: actualId,
                      itemName: titleName,
                      itemType: 'directory',
                    })
                  }
                >
                  <Share2 size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">Поделиться</span>
                </button>
              )}
              {isAudioDirectory && perms?.upload && (
                <button
                  type="button"
                  aria-label="Обложка"
                  className="snow-button inline-flex items-center gap-2 max-md:min-h-11 max-md:min-w-11 max-sm:size-11 max-sm:justify-center max-sm:p-0 rounded-theme border border-theme bg-theme-secondary px-4 py-2 text-sm font-medium text-theme-secondary transition-colors hover:bg-theme-hover hover:text-theme-primary"
                  onClick={() =>
                    actualId && setCoverTarget({ id: actualId, url: directoryContents.cover_url })
                  }
                >
                  <Image size={16} aria-hidden="true" />
                  <span className="hidden sm:inline">Обложка</span>
                </button>
              )}
              {!isPersonal &&
                !directoryInfo?.is_music_root &&
                !directoryInfo?.is_photo_root &&
                !directoryInfo?.is_video_root && (
                  <button
                    onClick={() =>
                      navigate(
                        isSharedRootDirectory
                          ? `/shared/${actualId}/settings`
                          : `/directories/${actualId}/settings`,
                      )
                    }
                    className="snow-button inline-flex items-center gap-2 max-md:min-h-11 max-md:min-w-11 max-sm:size-11 max-sm:justify-center max-sm:p-0 px-4 py-2 border border-theme bg-theme-secondary text-theme-secondary hover:text-theme-primary hover:bg-theme-hover rounded-theme transition-colors text-sm font-medium"
                  >
                    <Settings size={16} />
                    <span className="hidden sm:inline">
                      {isSharedRootDirectory
                        ? perms?.invite
                          ? 'Настройки папки'
                          : 'Участники'
                        : 'Настройки папки'}
                    </span>
                  </button>
                )}
              {firstTrack && (
                <Button
                  className="inline-flex items-center gap-2 max-md:min-h-11"
                  onClick={() => void startTrack(firstTrack.id, false)}
                >
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                  Слушать
                </Button>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 truncate text-sm text-theme-secondary">
              {isSorting ? (
                <span role="status" className="inline-flex items-center gap-2">
                  <span
                    className="size-3 rounded-theme border-2 border-theme border-t-brand motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                  Сортируем…
                </span>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-10 border border-theme bg-theme-secondary hover:border-brand max-sm:px-2"
                  onClick={() => selection.replace(explorerKeys)}
                  style={{ visibility: selectedItems.length ? 'hidden' : 'visible' }}
                  disabled={
                    !explorerKeys.length ||
                    batchBusy ||
                    selectedItems.length === explorerKeys.length
                  }
                >
                  Выбрать всё
                </Button>
              )}
            </div>
            <DirectoryViewControls
              sort={sort}
              onSortChange={changeSort}
              viewMode={viewMode}
              onViewModeChange={handleViewModeChange}
              showViewToggle={!isVideoDirectory && !isAudioDirectory && !isPhotoDirectory}
            />
          </div>
        </div>
      )}
      {dragPreview && (
        <div
          aria-hidden="true"
          data-drop-feedback={dragPreview.state}
          className="pointer-events-none fixed z-[55] max-w-60 rounded-theme border border-theme bg-theme-secondary px-3 py-2 text-sm text-theme-primary shadow-theme-dropdown"
          style={{
            left: Math.min(dragPreview.x + 12, window.innerWidth - 248),
            top: Math.max(0, dragPreview.y - 38),
          }}
        >
          <span className="block truncate">{dragPreview.label}</span>
        </div>
      )}
      {!isEmpty && explorerActions}
      {isSharedDirectory && actualId && <SessionBanner key={actualId} directory={actualId} />}
      <div className="mt-3">
        {isVideoDirectory ? (
          <div data-explorer-background>
            {(filteredSubdirectories.length > 0 ||
              directoryInfo.is_video_root ||
              perms?.create_folder) && (
              <ItemGroup
                videoLayout="folders"
                title="Плейлисты"
                action={
                  perms?.create_folder ? (
                    <button
                      type="button"
                      onClick={() => setIsCreateFolderModalOpen(true)}
                      className="inline-flex items-center gap-2 text-brand hover:text-brand-hover font-medium"
                    >
                      Создать плейлист
                      <img alt="" src={videoPlus} />
                    </button>
                  ) : undefined
                }
                viewMode="grid"
                hasMore={hasMoreDirs}
                isLoadingMore={isLoadingMoreDirs}
                sentinelRef={dirsSentinelRef}
              >
                {filteredSubdirectories.map((item) =>
                  renderExplorerItem('directory', item.id, renderFolder(item), 'grid'),
                )}
              </ItemGroup>
            )}
            <ItemGroup
              title="Все добавленные видео"
              videoLayout="clips"
              viewMode="grid"
              hasMore={hasMoreFiles}
              isLoadingMore={isLoadingMoreFiles}
              sentinelRef={filesSentinelRef}
            >
              {formattedFiles.map((item) =>
                renderExplorerItem('file', item.id, renderFile(item), 'grid'),
              )}
            </ItemGroup>
            {!formattedFiles.length &&
              (perms?.upload ? (
                <DropZone
                  onFilesDrop={handleFilesDrop}
                  accept={mediaAccept('video')}
                  className="mt-3 min-h-48"
                />
              ) : (
                <p className="text-theme-muted">В этой папке пока нет видео</p>
              ))}
          </div>
        ) : isEmpty ? (
          <div className="mt-4">
            {perms?.upload ? (
              <DropZone
                onFilesDrop={handleFilesDrop}
                accept={mediaAccept(directoryInfo?.purpose)}
                className="min-h-[300px]"
              />
            ) : (
              <div className="min-h-[300px] flex items-center justify-center border-2 border-dashed border-theme-hover rounded-theme bg-theme-tertiary">
                <p className="text-theme-muted">Директория пуста</p>
              </div>
            )}
            <div className="text-center mt-6">
              <p className="text-sm text-theme-secondary">
                {perms?.create_folder ? (
                  <>
                    <button
                      onClick={() => setIsCreateFolderModalOpen(true)}
                      className="text-brand hover:text-brand-hover font-medium"
                    >
                      Создайте свою первую папку
                    </button>
                    <br />
                    для удобного хранения файлов
                  </>
                ) : (
                  'У вас нет прав для добавления файлов в эту дирекцию'
                )}
              </p>
            </div>
          </div>
        ) : isPhotoDirectory ? (
          <div className="space-y-3" data-explorer-background>
            {filteredSubdirectories.length > 0 && (
              <ItemGroup
                title="Папки"
                viewMode="grid"
                hasMore={hasMoreDirs}
                isLoadingMore={isLoadingMoreDirs}
                sentinelRef={dirsSentinelRef}
              >
                {filteredSubdirectories.map((item) =>
                  renderExplorerItem('directory', item.id, renderFolder(item), 'grid'),
                )}
              </ItemGroup>
            )}
            {isPhotoDirectory && allFiles.length > 0 && (
              <>
                <PhotoGallery
                  pagination={{
                    hasMore: hasMoreFiles,
                    loading: isLoadingMoreFiles,
                    load: loadMoreFiles,
                  }}
                  key={actualId}
                  photos={allFiles}
                  renderTile={(id, tile) => renderExplorerItem('file', id, tile, 'grid')}
                  token={accessToken}
                  favorites={
                    new Set(formattedFiles.filter((file) => file.isFavorite).map((file) => file.id))
                  }
                  onFavorite={handleToggleFavorite}
                  getActions={(photo, inViewer) => ({
                    properties: { kind: 'file', id: photo.id },
                    onTransfer:
                      photo.owner_id && photo.owner_id === user?.id && perms?.delete
                        ? () => setTransfer({ kind: 'file', id: photo.id, name: photo.filename })
                        : undefined,
                    onDownload: perms?.download ? () => void handleDownload(photo.id) : undefined,
                    onConvert: perms?.download ? () => handleConvert(photo.id) : undefined,
                    onShare: perms?.create_link
                      ? () =>
                          setShareModalState({
                            itemId: photo.id,
                            itemName: photo.filename,
                            fromViewer: inViewer,
                            itemType: 'file',
                          })
                      : undefined,
                    onRename: perms?.rename
                      ? () => {
                          const file = allFiles.find((entry) => entry.id === photo.id);
                          if (file)
                            setRenameState({
                              id: file.id,
                              name: file.filename,
                              extension: file.extension,
                              fromViewer: inViewer,
                              type: 'file',
                            });
                        }
                      : undefined,
                    onMove: perms?.delete ? () => handleMoveFile(photo.id, inViewer) : undefined,
                    onDelete: perms?.delete ? () => void handleDeleteFile(photo.id) : undefined,
                  })}
                />
                {hasMoreFiles && <div ref={filesSentinelRef} />}
                {isLoadingMoreFiles && <p role="status">Загрузка фотографий…</p>}
              </>
            )}
          </div>
        ) : isAudioDirectory ? (
          <div className="space-y-3" data-explorer-background>
            {filteredSubdirectories.length > 0 && (
              <ItemGroup
                title="Плейлисты"
                viewMode="grid"
                hasMore={hasMoreDirs}
                isLoadingMore={isLoadingMoreDirs}
                sentinelRef={dirsSentinelRef}
              >
                {filteredSubdirectories.map((item) =>
                  renderExplorerItem('directory', item.id, renderFolder(item), 'grid'),
                )}
              </ItemGroup>
            )}
            {formattedFiles.length > 0 && (
              <ItemGroup
                title="Треки"
                viewMode={'list'}
                hasMore={hasMoreFiles}
                isLoadingMore={isLoadingMoreFiles}
                sentinelRef={filesSentinelRef}
              >
                {formattedFiles.map((item) =>
                  renderExplorerItem('file', item.id, renderFile(item), 'list'),
                )}
              </ItemGroup>
            )}
          </div>
        ) : (
          <DirectoryContentsView
            viewMode={viewMode}
            sort={sort}
            onSortChange={changeSort}
            directories={{
              hasMore: hasMoreDirs,
              loading: isLoadingMoreDirs,
              sentinelRef: dirsSentinelRef,
            }}
            files={{
              hasMore: hasMoreFiles,
              loading: isLoadingMoreFiles,
              sentinelRef: filesSentinelRef,
            }}
          >
            {filteredSubdirectories.map((item) =>
              renderExplorerItem('directory', item.id, renderFolder(item)),
            )}
            {formattedFiles.map((item) => renderExplorerItem('file', item.id, renderFile(item)))}
          </DirectoryContentsView>
        )}
      </div>
      {batchBusy && archiveController.current && (
        <Button variant="secondary" onClick={() => archiveController.current?.abort()}>
          Отменить скачивание
        </Button>
      )}
      <div className="min-h-16 flex-1" data-explorer-background="spacer" />

      <ConfirmModal
        isOpen={batchModal === 'trash'}
        onClose={() => {
          if (!batchBusy) closeBatchModal();
        }}
        onConfirm={() => void mutateSelected('trash')}
        isConfirming={batchBusy}
        title={`Отправить в корзину? Выбрано: ${selectedItems.length}`}
        description="Элементы можно восстановить из корзины."
        confirmLabel="В корзину"
      />
      {batchModal === 'move' && (
        <MoveFileModal
          isOpen
          onClose={closeBatchModal}
          fileId=""
          fileName=""
          currentDirectoryId={actualId || ''}
          batch={{
            count: selectedItems.length,
            hasFiles: selectedItems.some((item) => item.kind === 'file'),
            folderIds: selectedItems
              .filter((item) => item.kind === 'directory')
              .map((item) => item.id),
            move: (destination) => mutateSelected('move', destination),
          }}
        />
      )}

      <ContextMenu isOpen={!!contextMenuPos} onClose={closeContextMenu} position={contextMenuPos}>
        <DirectorySortMenuItems
          value={sort}
          onChange={(value) => {
            changeSort(value);
            closeContextMenu();
          }}
        />
        <div className="border-t border-theme">
          {isVideoDirectory ? (
            <>
              {[
                ['Выбрать всё', () => selection.replace(explorerKeys), !!explorerKeys.length],
                ['Создать плейлист', () => setIsCreateFolderModalOpen(true), perms?.create_folder],
                [
                  'Поделиться',
                  () =>
                    actualId &&
                    setShareModalState({
                      itemId: actualId,
                      itemName: titleName,
                      itemType: 'directory',
                    }),
                  perms?.create_link,
                ],
              ].map(([label, action, allowed]) =>
                allowed ? (
                  <button
                    key={String(label)}
                    type="button"
                    role="menuitem"
                    className="flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover sm:px-3 sm:py-2 sm:text-sm"
                    onClick={() => {
                      if (typeof action === 'function') action();
                      closeContextMenu();
                    }}
                  >
                    {String(label)}
                  </button>
                ) : null,
              )}
            </>
          ) : (
            <>
              {' '}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsUploadModalOpen(true);
                  closeContextMenu();
                }}
                className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
              >
                <Upload size={18} className="group-hover:text-brand transition-colors sm:size-4" />
                Загрузить файлы
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsCreateFolderModalOpen(true);
                  closeContextMenu();
                }}
                className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
              >
                <FolderPlus
                  size={18}
                  className="group-hover:text-brand transition-colors sm:size-4"
                />
                Создать папку
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleViewModeChange(viewMode === 'grid' ? 'list' : 'grid');
                  closeContextMenu();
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
            </>
          )}
          {!isPersonal && !directoryInfo?.is_photo_root && !directoryInfo?.is_video_root && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                navigate(
                  isSharedRootDirectory
                    ? `/shared/${actualId}/settings`
                    : `/directories/${actualId}/settings`,
                );
                closeContextMenu();
              }}
              className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
            >
              <Settings size={18} className="group-hover:text-brand transition-colors sm:size-4" />
              Настройки директории
            </button>
          )}
        </div>
      </ContextMenu>

      <Modal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        title="Загрузить файл"
        maxWidth="lg"
      >
        <DropZone onFilesDrop={handleFilesDrop} accept={mediaAccept(directoryInfo?.purpose)} />
      </Modal>

      <Modal
        isOpen={!!coverTarget}
        onClose={() => !isSavingCover && setCoverTarget(undefined)}
        title="Обложка плейлиста"
        maxWidth="sm"
      >
        <div className="space-y-3">
          <p className="text-sm text-theme-secondary">JPEG, PNG или GIF до 10 МиБ</p>
          <label className="relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-theme border border-dashed border-theme bg-theme-tertiary p-4 text-sm text-brand transition-colors hover:bg-theme-hover focus-within:outline focus-within:outline-brand">
            <Image size={22} aria-hidden="true" />
            {isSavingCover ? 'Сохраняем обложку…' : 'Выбрать фото'}
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/gif"
              disabled={isSavingCover}
              onChange={(event) => {
                const photo = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (photo) void changeCover(photo);
              }}
            />
          </label>
          {coverTarget?.url && (
            <Button variant="secondary" disabled={isSavingCover} onClick={() => void changeCover()}>
              Убрать обложку
            </Button>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={isCreateFolderModalOpen}
        onClose={() => !isCreatingFolder && setIsCreateFolderModalOpen(false)}
        title={createFolderLabel}
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-theme-secondary mb-1.5 block">
              {isVideoDirectory || isAudioDirectory ? 'Название плейлиста' : 'Название папки'}
            </label>
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Введите название..."
              className="w-full px-3 py-2.5 rounded-theme border-2 border-theme-hover bg-theme-tertiary text-theme-primary placeholder:text-theme-muted outline-none focus:border-brand transition-colors text-sm"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolder();
              }}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setIsCreateFolderModalOpen(false)}
              disabled={isCreatingFolder}
              className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-theme bg-theme-secondary text-theme-secondary hover:text-theme-primary hover:bg-theme-hover rounded-theme transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Отмена
            </button>
            <button
              onClick={handleCreateFolder}
              disabled={!newFolderName.trim() || isCreatingFolder}
              className="flex-1 inline-flex items-center justify-center px-4 py-2 bg-brand text-theme-on-brand hover:bg-brand-hover rounded-theme transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreatingFolder ? 'Создание...' : 'Создать'}
            </button>
          </div>
        </div>
      </Modal>

      {transfer && accessToken && (
        <OwnershipModal
          target={transfer}
          token={accessToken}
          onClose={() => setTransfer(undefined)}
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
          onRename={renameState.type === 'file' ? handleRenameFile : handleRenameFolder}
        />
      )}

      {shareModalState && accessToken && (
        <ShareLinkModal
          isOpen
          native={shareModalState.fromViewer}
          onClose={() => setShareModalState(null)}
          itemId={shareModalState.itemId}
          itemName={shareModalState.itemName}
          itemType={shareModalState.itemType}
          accessToken={accessToken}
          onLinksChanged={(hasLinks) => {
            if (shareModalState.itemType === 'file') {
              setAllFiles((prev) =>
                prev.map((f) =>
                  f.id === shareModalState.itemId ? { ...f, has_share_links: hasLinks } : f,
                ),
              );
            } else {
              setAllSubdirectories((prev) =>
                prev.map((d) =>
                  d.id === shareModalState.itemId ? { ...d, has_share_links: hasLinks } : d,
                ),
              );
            }
          }}
          onLinkDeleted={(info) => {
            const itemId = shareModalState.itemId;
            const itemType = shareModalState.itemType;
            const { accessType, expiresAt } = info;
            let undoing = false;
            showToast('Ссылка общего доступа удалена', 'undo', 'Отменить', async () => {
              if (undoing) return;
              undoing = true;
              try {
                const body = { access_type: accessType, expires_at: expiresAt };
                if (itemType === 'file') {
                  await createShareLink(accessToken, itemId, body);
                } else {
                  await createDirectoryShareLink(accessToken, itemId, body);
                }
                refreshUser();
                if (itemType === 'file') {
                  setAllFiles((prev) =>
                    prev.map((f) => (f.id === itemId ? { ...f, has_share_links: true } : f)),
                  );
                  setDirectoryContents((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      files: prev.files.map((f) =>
                        f.id === itemId ? { ...f, has_share_links: true } : f,
                      ),
                    };
                  });
                } else {
                  setAllSubdirectories((prev) =>
                    prev.map((d) => (d.id === itemId ? { ...d, has_share_links: true } : d)),
                  );
                  setDirectoryContents((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      subdirectories: prev.subdirectories.map((d) =>
                        d.id === itemId ? { ...d, has_share_links: true } : d,
                      ),
                    };
                  });
                }
                setShareLinkRefreshKey((k) => k + 1);
              } catch (err) {
                console.error('Failed to undo share link delete:', err);
              }
            });
          }}
          refreshKey={shareLinkRefreshKey}
        />
      )}

      <MoveFileModal
        native={moveFromViewer}
        isOpen={isMoveModalOpen}
        onClose={() => setIsMoveModalOpen(false)}
        fileId={moveFileId}
        fileName={moveFileName}
        currentDirectoryId={actualId || ''}
        itemType={moveItemType}
        onMoveComplete={handleMoveComplete}
      />

      {convertFileData && (
        <ConvertModal
          onClose={() => setConvertFileData(null)}
          fileId={convertFileData.id}
          fileName={convertFileData.filename}
          mimeType={convertFileData.mimeType}
          extension={convertFileData.extension}
        />
      )}
    </ExplorerSurface>
  );
};

export default DirectoryPage;
