import { VideoWatch } from '../components/VideoWatch';
import { DirectoryContentsView } from '../components/ui/DirectoryContentsView';
import { DirectorySortMenuItems } from '../components/ui/DirectorySort';
import { useDirectoryStore } from '../store/directoryStore';
import { CopyToStorageButton } from '../components/ui/CopyToStorageButton';
import { PhotoGallery } from '../components/ui/PhotoGallery';
import { SelectableExplorer } from '../components/ui/SelectableExplorer';
import { downloadArchive } from '../utils/explorerArchive';
import type { ExplorerEntry } from '../utils/explorerBatch';
import {
  PlaybackTrack,
  playTrack,
  toggleTrack,
  useAudioPlayback,
} from '../store/audioPlaybackStore';
import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Grid3X3,
  List,
  Folder,
  Download,
  KeyRound,
  Eye,
  EyeOff,
  Home,
  Images,
  ChevronRight,
  Link as LinkIcon,
} from 'lucide-react';
import {
  resolveDirectoryShareLink,
  DirectoryShareLinkResolveResult,
  DirectoryShareLinkFile,
  DirectoryShareLinkSubdir,
} from '../api/sharelinks';
import { useAuthStore } from '../store/authStore';
import SEOHead from '../components/SEOHead';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { AudioPreview } from '../components/ui/AudioPreview';
import { FileIcon } from '../components/ui/FileIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { DirectoryViewControls } from '../components/ui/DirectoryViewControls';
import { ViewMode } from '../components/ui/ViewToggle';
import { ItemGroup } from '../components/ui/ItemGroup';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { ContextMenu } from '../components/ui/ContextMenu';
import { FolderGridItem } from '../components/ui/FolderGridItem';
import { FolderItem } from '../components/ui/FolderItem';
import { FileGridItem } from '../components/ui/FileGridItem';
import { FileItem } from '../components/ui/FileItem';
import { resolveFileIconType, getFileTypeDisplay } from '../utils/fileType';
import { formatFileSize, formatDate } from '../utils/format';
import { useToastStore } from '../hooks/useToast';

const SUPPORTED_EXTENSIONS_FOR_VIEW = new Set([
  'pdf',
  'txt',
  'md',
  'csv',
  'xml',
  'json',
  'js',
  'ts',
  'jsx',
  'tsx',
  'html',
  'css',
  'scss',
  'py',
  'java',
  'cpp',
  'c',
  'go',
  'rs',
  'rb',
  'php',
  'sh',
  'bash',
  'sql',
  'yaml',
  'yml',
]);

const CODE_EXTENSIONS = new Set([
  'js',
  'ts',
  'jsx',
  'tsx',
  'html',
  'css',
  'scss',
  'json',
  'xml',
  'yaml',
  'yml',
  'py',
  'java',
  'cpp',
  'c',
  'go',
  'rs',
  'rb',
  'php',
  'sh',
  'bash',
  'sql',
]);

const PROBLEMATIC_EXTENSIONS = new Set(['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']);

type PreviewType = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'code' | 'unsupported';

function determinePreviewType(mimeType: string, extension: string): PreviewType {
  const ext = extension.replace(/^\./, '').toLowerCase();
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'unsupported';
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return 'unsupported';
  if (mimeType.includes('word') || mimeType.includes('document')) return 'unsupported';
  if (mimeType.startsWith('text/')) return 'text';
  if (SUPPORTED_EXTENSIONS_FOR_VIEW.has(ext)) {
    return CODE_EXTENSIONS.has(ext) ? 'code' : 'text';
  }
  return 'unsupported';
}

interface Breadcrumb {
  id: string;
  name: string;
}

function parsePath(path: string): string[] {
  if (!path) return [];
  return path.split(',').filter(Boolean);
}

function encodePath(ids: string[]): string {
  return ids.join(',');
}

const SharedDirectoryPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const playbackTrack = useAudioPlayback((state) => state.track);
  const playbackActive = useAudioPlayback((state) => state.playing);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const accessToken = useAuthStore((state) => state.accessToken);

  const pathParam = searchParams.get('path') || '';
  const pathIds = useMemo(() => parsePath(pathParam), [pathParam]);
  const subDirId = pathIds.length > 0 ? pathIds[pathIds.length - 1] : '';
  const sortScope = `share:${token}:${subDirId || 'root'}`;
  const sort = useDirectoryStore((state) => state.directorySorts[sortScope]);
  const setDirectorySort = useDirectoryStore((state) => state.setDirectorySort);
  const selectedSort = sort || { field: null, order: 'asc' as const };
  const sortParams = useMemo(
    () => (sort?.field ? { sortBy: sort.field, order: sort.order } : {}),
    [sort?.field, sort?.order],
  );
  const requestVersion = useRef(0);
  const loadScope = useRef('');
  const hasData = useRef(false);
  const refreshing = useRef(false);
  const requests = useRef(new Set<AbortController>());
  const [backgroundMenu, setBackgroundMenu] = useState(false);
  useEffect(
    () => () => {
      requests.current.forEach((request) => request.abort());
    },
    [],
  );

  const previewFileId = searchParams.get('file') || '';

  const [data, setData] = useState<DirectoryShareLinkResolveResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([]);

  const [allSubdirs, setAllSubdirs] = useState<DirectoryShareLinkSubdir[]>([]);
  const [allFiles, setAllFiles] = useState<DirectoryShareLinkFile[]>([]);
  const [dirsCursor, setDirsCursor] = useState<string | undefined>();
  const [filesCursor, setFilesCursor] = useState<string | undefined>();
  const [hasMoreDirs, setHasMoreDirs] = useState(false);
  const [hasMoreFiles, setHasMoreFiles] = useState(false);
  const [isLoadingMoreDirs, setIsLoadingMoreDirs] = useState(false);
  const [isLoadingMoreFiles, setIsLoadingMoreFiles] = useState(false);

  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [savedPassword, setSavedPassword] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const dirNamesRef = useRef<Record<string, string>>({});
  const initDoneRef = useRef(false);
  // Restore directory names from sessionStorage on mount
  if (token && !initDoneRef.current) {
    initDoneRef.current = true;
    try {
      const stored = sessionStorage.getItem(`sd_path_names_${token}`);
      if (stored) dirNamesRef.current = JSON.parse(stored);
    } catch {
      /* ignore */
    }
  }
  const persistDirNames = useCallback(() => {
    if (!token) return;
    try {
      sessionStorage.setItem(`sd_path_names_${token}`, JSON.stringify(dirNamesRef.current));
    } catch {
      /* ignore */
    }
  }, [token]);
  const [preferredViewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('sharedDirViewMode') as ViewMode) || 'grid';
  });
  const [contextMenuItem, setContextMenuItem] = useState<{
    id: string;
    type: 'file' | 'dir';
  } | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const showToast = useToastStore((state) => state.showToast);

  const fetchData = useCallback(
    async (pw?: string) => {
      if (!token) return;
      const activePassword = pw !== undefined ? pw : savedPassword;
      const version = ++requestVersion.current;
      requests.current.forEach((request) => request.abort());
      requests.current.clear();
      const controller = new AbortController();
      requests.current.add(controller);
      setIsLoadingMoreDirs(false);
      setIsLoadingMoreFiles(false);
      const scope = `${token}:${subDirId}`;
      if (loadScope.current !== scope) {
        loadScope.current = scope;
        hasData.current = false;
        setData(null);
      }
      if (!hasData.current) setIsLoading(true);
      refreshing.current = true;
      setDirsCursor(undefined);
      setFilesCursor(undefined);
      setHasMoreDirs(false);
      setHasMoreFiles(false);
      setError(null);
      try {
        const result = await resolveDirectoryShareLink(
          token,
          { subDirId: subDirId || undefined, ...sortParams },
          accessToken,
          activePassword,
          controller.signal,
        );
        if (version !== requestVersion.current || controller.signal.aborted) return;
        hasData.current = true;
        setData(result);
        setAllSubdirs(result.subdirectories);
        setAllFiles(result.files);
        setDirsCursor(result.next_dirs_cursor);
        setFilesCursor(result.next_files_cursor);
        setHasMoreDirs(!!result.next_dirs_cursor);
        setHasMoreFiles(!!result.next_files_cursor);
        setNeedsPassword(false);

        // Store directory names for breadcrumbs
        if (subDirId) {
          dirNamesRef.current[subDirId] = result.name;
        } else {
          dirNamesRef.current['root'] = result.name;
        }
        persistDirNames();

        // Rebuild breadcrumbs from stored names
        setBreadcrumbs(() => {
          const rootName =
            dirNamesRef.current['root'] ||
            (subDirId && result.purpose === 'image' ? 'Галерея' : result.name);
          const crumbs: Breadcrumb[] = [{ id: '', name: rootName }];
          pathIds.forEach((id) => {
            crumbs.push({
              id,
              name: dirNamesRef.current[id] || '...',
            });
          });
          return crumbs;
        });
      } catch (err: any) {
        if (version !== requestVersion.current || controller.signal.aborted) return;
        if (err?.status === 404) {
          setError('Ссылка не найдена или истёк срок действия');
        } else if (err?.status === 401) {
          setError('Для доступа необходимо войти в аккаунт');
        } else if (err?.status === 403) {
          if (pw === undefined && !savedPassword) {
            setNeedsPassword(true);
          } else {
            setPasswordError('Неверный пароль');
          }
        } else {
          setError(err?.message || 'Не удалось загрузить содержимое');
        }
      } finally {
        requests.current.delete(controller);
        if (version === requestVersion.current && !controller.signal.aborted) {
          refreshing.current = false;
          setIsLoading(false);
          setIsNavigating(false);
        }
      }
    },
    [token, subDirId, accessToken, savedPassword, pathIds, persistDirNames, sortParams],
  );

  const loadMoreDirs = useCallback(() => {
    if (!token || !dirsCursor || isLoadingMoreDirs || refreshing.current) return;
    const version = requestVersion.current;
    const controller = new AbortController();
    requests.current.add(controller);
    setIsLoadingMoreDirs(true);
    resolveDirectoryShareLink(
      token,
      { subDirId: subDirId || undefined, dirsCursor, dirsLimit: 20, ...sortParams },
      accessToken,
      savedPassword,
      controller.signal,
    )
      .then((result) => {
        if (version !== requestVersion.current || controller.signal.aborted) return;
        setAllSubdirs((prev) => [...prev, ...result.subdirectories]);
        setDirsCursor(result.next_dirs_cursor);
        setHasMoreDirs(!!result.next_dirs_cursor);
      })
      .catch((err) => console.error('loadMoreDirs error', err))
      .finally(() => {
        requests.current.delete(controller);
        if (version === requestVersion.current && !controller.signal.aborted)
          setIsLoadingMoreDirs(false);
      });
  }, [token, subDirId, accessToken, savedPassword, dirsCursor, isLoadingMoreDirs, sortParams]);

  const deepPreviewAttempt = useRef('');
  const loadMoreFiles = useCallback(async () => {
    if (!token || !filesCursor || isLoadingMoreFiles || refreshing.current) return false;
    const version = requestVersion.current;
    const controller = new AbortController();
    requests.current.add(controller);
    setIsLoadingMoreFiles(true);
    return resolveDirectoryShareLink(
      token,
      { subDirId: subDirId || undefined, filesCursor, filesLimit: 20, ...sortParams },
      accessToken,
      savedPassword,
      controller.signal,
    )
      .then((result) => {
        if (version !== requestVersion.current || controller.signal.aborted) return false;
        setAllFiles((prev) => [...prev, ...result.files]);
        setFilesCursor(result.next_files_cursor);
        setHasMoreFiles(!!result.next_files_cursor);
        return true;
      })
      .catch((err) => {
        console.error('loadMoreFiles error', err);
        return false;
      })
      .finally(() => {
        requests.current.delete(controller);
        if (version === requestVersion.current && !controller.signal.aborted)
          setIsLoadingMoreFiles(false);
      });
  }, [token, subDirId, accessToken, savedPassword, filesCursor, isLoadingMoreFiles, sortParams]);

  useEffect(() => {
    setNeedsPassword(false);
    setPassword('');
    setPasswordError(null);
    setIframeError(false);
    fetchData();
  }, [fetchData, savedPassword]);

  const closeContextMenu = useCallback(() => {
    setContextMenuItem(null);
    setContextMenuPos(null);
    setBackgroundMenu(false);
  }, []);

  const { sentinelRef: dirsSentinelRef } = useInfiniteScroll(
    loadMoreDirs,
    hasMoreDirs && !isLoadingMoreDirs && !!dirsCursor,
  );
  const { sentinelRef: filesSentinelRef } = useInfiniteScroll(
    loadMoreFiles,
    hasMoreFiles && !isLoadingMoreFiles && !!filesCursor,
  );

  const handleCopyLink = useCallback(
    async (id: string, type: 'file' | 'dir') => {
      if (!token) return;
      const params = new URLSearchParams();
      if (type === 'file') {
        params.set('file', id);
        if (pathParam) params.set('path', pathParam);
      } else {
        params.set('path', [...pathIds, id].join(','));
      }
      try {
        await navigator.clipboard.writeText(
          `${window.location.origin}/share/dir/${token}?${params}`,
        );
        showToast('Ссылка скопирована в буфер обмена', 'success');
      } catch {
        showToast('Не удалось скопировать ссылку', 'error');
      }
      setContextMenuItem(null);
      setContextMenuPos(null);
    },
    [token, pathIds, pathParam, showToast],
  );

  const handleContextMenu = useCallback((e: React.MouseEvent, id: string, type: 'file' | 'dir') => {
    e.preventDefault();
    e.stopPropagation();
    setBackgroundMenu(false);
    setContextMenuItem({ id, type });
    setContextMenuPos({ x: e.clientX, y: e.clientY });
  }, []);

  const handlePasswordSubmit = async () => {
    if (!token || !password) return;
    setIsSubmittingPassword(true);
    setPasswordError(null);
    setSavedPassword(password);
    await fetchData(password);
    setIsSubmittingPassword(false);
  };

  const handleNavigate = (dirId: string) => {
    // Store subdirectory name from current listing before navigation
    const subdir = allSubdirs.find((s) => s.id === dirId);
    if (subdir) {
      dirNamesRef.current[dirId] = subdir.name;
      persistDirNames();
    }
    setIsNavigating(true);
    const newPathIds = [...pathIds, dirId];
    setSearchParams({ path: encodePath(newPathIds) });
    // Add pending breadcrumb entry (name will be filled by fetchData if missing)
    setBreadcrumbs((prev) => [...prev, { id: dirId, name: '...' }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    if (index === breadcrumbs.length - 1) return;
    setIsNavigating(true);
    const newPathIds = pathIds.slice(0, index);
    setSearchParams(newPathIds.length > 0 ? { path: encodePath(newPathIds) } : {});
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleGoBack = () => {
    if (previewFileId) {
      setSearchParams(pathParam ? { path: pathParam } : {});
      setIframeError(false);
    }
  };

  const continuation = useRef<string>();
  const handleFileClick = (file: DirectoryShareLinkFile, play = false) => {
    continuation.current = play ? file.id : undefined;
    setIframeError(false);
    setSearchParams({ ...(pathParam ? { path: pathParam } : {}), file: file.id });
  };

  const viewMode = data?.purpose === 'video' ? 'grid' : preferredViewMode;
  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('sharedDirViewMode', mode);
  };

  const handleDownload = useCallback(async (url: string, filename: string) => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
    } catch {
      window.open(url, '_blank');
    }
  }, []);

  const publicTrack = (file: DirectoryShareLinkFile): PlaybackTrack => ({
    id: file.id,
    name: file.filename,
    cover: file.cover_url ?? data?.cover_url,
    src: file.url,
    collection: data?.name,
    publicPath: `/share/dir/${token}?${new URLSearchParams({
      ...(pathParam ? { path: pathParam } : {}),
      file: file.id,
    })}`,
    publicPlaylistPath:
      data?.purpose === 'audio'
        ? `/share/dir/${token}${pathParam ? `?${new URLSearchParams({ path: pathParam })}` : ''}`
        : undefined,
    loadPublicPlaylist: data?.purpose === 'audio' ? loadPublicPlaylist : undefined,
  });

  async function loadPublicPlaylist() {
    if (!token) return [];
    const files: DirectoryShareLinkFile[] = [];
    let cursor: string | undefined;
    do {
      const result = await resolveDirectoryShareLink(
        token,
        { subDirId: subDirId || undefined, filesCursor: cursor, filesLimit: 100 },
        accessToken,
        savedPassword,
      );
      files.push(...result.files);
      cursor = result.next_files_cursor;
    } while (cursor);
    return files.filter((file) => file.mime_type.startsWith('audio/')).map(publicTrack);
  }

  useEffect(() => {
    const attempt = `${previewFileId}|${filesCursor}`;
    if (
      previewFileId &&
      filesCursor &&
      hasMoreFiles &&
      !isLoadingMoreFiles &&
      deepPreviewAttempt.current !== attempt &&
      (!allFiles.some((file) => file.id === previewFileId) ||
        (data?.purpose === 'video' && allFiles[allFiles.length - 1]?.id === previewFileId))
    ) {
      deepPreviewAttempt.current = attempt;
      loadMoreFiles();
    }
  }, [
    previewFileId,
    filesCursor,
    hasMoreFiles,
    isLoadingMoreFiles,
    allFiles,
    loadMoreFiles,
    data?.purpose,
  ]);

  const previewFile =
    previewFileId && data ? allFiles.find((f) => f.id === previewFileId) || null : null;

  if (needsPassword && !data) {
    return (
      <div className="flex items-center justify-center min-h-[80vh] px-4">
        <SEOHead
          title="Директория защищена паролем"
          description="Для доступа к директории требуется пароль."
        />
        <Card className="w-full max-w-md">
          <div className="text-center space-y-1 mb-6">
            <div className="w-12 h-12 mx-auto flex items-center justify-center bg-brand/10 rounded-theme mb-3">
              <KeyRound size={22} className="text-brand" />
            </div>
            <h2 className="text-xl font-semibold text-theme-primary">
              Директория защищена паролем
            </h2>
            <p className="text-sm text-theme-muted">Введите пароль для доступа</p>
          </div>
          <div className="flex flex-col gap-3">
            <div className="relative group">
              <KeyRound
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-theme-muted group-hover:text-brand transition-colors"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handlePasswordSubmit()}
                placeholder="Пароль"
                autoComplete="new-password"
                autoFocus
                className="w-full pl-9 pr-10 py-2 rounded-theme border border-theme bg-theme-primary text-theme-primary outline-none focus:border-brand"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-theme-muted hover:text-brand transition-colors"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {passwordError && <p className="text-sm text-danger">{passwordError}</p>}
            <Button
              onClick={handlePasswordSubmit}
              disabled={!password || isSubmittingPassword}
              className="mt-1 w-full"
            >
              {isSubmittingPassword ? 'Проверка...' : 'Открыть'}
            </Button>
          </div>
          <p className="mt-6 text-center text-sm text-theme-secondary">
            <Link
              to={accessToken ? '/dashboard' : '/'}
              className="text-brand hover:text-brand-hover font-medium"
            >
              ← SharedSpace
            </Link>
          </p>
        </Card>
      </div>
    );
  }

  if (isLoading || isNavigating) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center bg-theme-primary">
        <SEOHead title="Загрузка..." description="Загрузка содержимого директории..." />
        <div className="w-8 h-8 border-4 border-brand border-t-transparent rounded-[50%] animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center bg-theme-primary px-4">
        <SEOHead title="Директория недоступна" description={error || 'Директория не найдена'} />
        <div className="text-center space-y-4 max-w-sm">
          <div className="w-16 h-16 mx-auto flex items-center justify-center bg-danger-light rounded-theme">
            <FileIcon type="unknown" size={28} />
          </div>
          <h1 className="text-xl font-semibold text-theme-primary">Директория недоступна</h1>
          <p className="text-sm text-theme-secondary">{error || 'Директория не найдена'}</p>
          <Link
            to={accessToken ? '/dashboard' : '/'}
            className="inline-flex items-center px-4 py-2 bg-brand text-theme-on-brand hover:bg-brand-hover rounded-theme text-sm font-medium transition-colors"
          >
            На главную
          </Link>
        </div>
      </div>
    );
  }

  if (previewFile) {
    const previewType = determinePreviewType(previewFile.mime_type, previewFile.extension);
    const ext = previewFile.extension.replace(/^\./, '').toLowerCase();
    const canPreview = previewType !== 'unsupported' && !PROBLEMATIC_EXTENSIONS.has(ext);
    const fileIconType = resolveFileIconType(previewFile.mime_type, previewFile.extension);

    if (previewType === 'video')
      return (
        <VideoWatch
          id={previewFile.id}
          title={previewFile.filename}
          src={previewFile.url}
          owner={data.owner_username}
          playlist={data.name}
          browse={
            token && data.purpose === 'video'
              ? {
                  path: pathIds,
                  share: token,
                  password: savedPassword,
                  select: (id, path) => {
                    continuation.current = id;
                    setSearchParams({
                      ...(path.length ? { path: encodePath(path) } : {}),
                      file: id,
                    });
                  },
                }
              : undefined
          }
          clips={allFiles.filter((item) => item.mime_type.startsWith('video/'))}
          start={continuation.current === previewFile.id}
          onSelect={(id) => {
            const target = allFiles.find((item) => item.id === id);
            if (target) handleFileClick(target, true);
          }}
          onBack={handleGoBack}
          onDownload={() => handleDownload(previewFile.url, previewFile.filename)}
          onShare="copy"
          actions={
            token && (
              <CopyToStorageButton
                source={{ share_token: token, file_id: previewFile.id }}
                password={savedPassword}
              />
            )
          }
        />
      );
    const renderPreview = () => {
      if (!canPreview || iframeError) {
        return (
          <div className="bg-theme-tertiary rounded-theme py-16 flex flex-col items-center gap-4 text-theme-muted group">
            <EyeOff
              size={64}
              className="text-theme-muted group-hover:text-brand transition-colors"
            />
            <p className="text-base font-medium">Просмотр недоступен</p>
            <p className="text-sm">Файл не может быть отображён в браузере</p>
            <button
              onClick={() => handleDownload(previewFile.url, previewFile.filename)}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-brand text-theme-on-brand hover:bg-brand-hover rounded-theme transition-colors text-sm font-medium"
            >
              <Download size={16} />
              Скачать файл
            </button>
          </div>
        );
      }
      switch (previewType) {
        case 'image':
          return (
            <div className="flex items-center justify-center bg-theme-tertiary rounded-theme overflow-hidden min-h-[400px]">
              <img
                src={previewFile.url}
                alt={previewFile.filename}
                className="max-w-full max-h-[70vh] object-contain"
                onError={() => setIframeError(true)}
              />
            </div>
          );
        case 'audio': {
          const session = data?.purpose === 'audio' ? publicTrack(previewFile) : undefined;
          return (
            <AudioPreview
              key={previewFile.id}
              name={previewFile.filename}
              collection={session?.collection}
              cover={session?.cover ?? previewFile.cover_url}
              session={session}
              localSrc={!session ? previewFile.url : undefined}
              onExpand={
                session
                  ? () => {
                      if (useAudioPlayback.getState().track?.publicPath !== session.publicPath)
                        playTrack(session, false, false);
                      navigate('/player', { state: { returnPath: session.publicPath } });
                    }
                  : undefined
              }
            />
          );
        }
        case 'pdf':
          return (
            <div className="bg-theme-tertiary rounded-theme overflow-hidden min-h-[500px]">
              <object
                data={previewFile.url}
                type="application/pdf"
                className="w-full h-[70vh]"
                onError={() => setIframeError(true)}
              >
                <div className="flex flex-col items-center gap-4 py-12 text-theme-muted">
                  <FileIcon type="pdf" size={48} />
                  <p>Не удалось загрузить PDF</p>
                </div>
              </object>
            </div>
          );
        case 'text':
        case 'code':
          return (
            <div className="bg-theme-tertiary rounded-theme overflow-hidden min-h-[400px]">
              <iframe
                ref={iframeRef}
                src={previewFile.url}
                className="w-full h-[70vh]"
                title={previewFile.filename}
                sandbox="allow-scripts allow-same-origin"
                onError={() => setIframeError(true)}
              />
            </div>
          );
        default:
          return null;
      }
    };

    return (
      <div className="space-y-6">
        <SEOHead
          title={previewFile.filename}
          description={`Файл · ${formatFileSize(previewFile.size)} · Общая папка ${data.name}`}
          ogImage={previewFile.mime_type.startsWith('image/') ? previewFile.url : undefined}
          canonical={`https://shared-space.ru/share/dir/${token}?file=${previewFileId}`}
        />
        <div>
          <button
            onClick={handleGoBack}
            className="inline-flex items-center gap-2 text-sm text-theme-secondary hover:text-theme-primary transition-colors max-w-full"
          >
            <ArrowLeft size={16} className="shrink-0" />
            <span className="truncate">Вернуться в {data.name}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="bg-theme-secondary border border-theme rounded-theme p-4 shadow-theme-card">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-medium text-theme-secondary">Предпросмотр</h2>
                {token && (
                  <CopyToStorageButton
                    source={{ share_token: token, file_id: previewFile.id }}
                    password={savedPassword}
                  />
                )}
                <button
                  onClick={() => handleDownload(previewFile.url, previewFile.filename)}
                  aria-label="Скачать файл"
                  title="Скачать файл"
                  className="group inline-flex h-9 w-9 items-center justify-center gap-2 rounded-theme border border-brand/30 bg-brand-light text-brand transition-colors hover:bg-brand hover:text-theme-on-brand sm:w-auto sm:px-3 sm:text-sm sm:font-medium"
                >
                  <Download
                    size={16}
                    className="group-hover:[animation:ss-bounce-up_0.4s_ease-in-out]"
                  />
                  <span className="hidden sm:inline">Скачать</span>
                </button>
              </div>
              {renderPreview()}
            </div>
          </div>
          <div className="space-y-4">
            <div className="bg-theme-secondary border border-theme rounded-theme p-5 shadow-theme-card">
              <h3 className="font-medium text-theme-primary mb-3">Информация о файле</h3>
              <div className="flex items-center gap-3 p-3 bg-theme-tertiary rounded-theme border border-theme">
                <div className="p-2 bg-theme-secondary rounded-theme shadow-theme-card shrink-0">
                  <FileIcon type={fileIconType} size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-theme-primary font-medium truncate">
                    {previewFile.filename}
                  </p>
                  <p className="text-xs text-theme-muted">Файл</p>
                </div>
              </div>
              <div className="my-4 border-t border-theme" />
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-theme-secondary">Тип</span>
                  <span className="text-theme-primary font-medium">
                    {getFileTypeDisplay(previewFile.mime_type, previewFile.extension)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-theme-secondary">Размер</span>
                  <span className="text-theme-primary font-medium">
                    {formatFileSize(previewFile.size)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-theme-secondary">Владелец</span>
                  <span className="text-theme-primary font-medium">{data.owner_username}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-theme-secondary">Создан</span>
                  <span className="text-theme-primary font-medium">
                    {formatDate(previewFile.created_at)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const crumbs = breadcrumbs.length > 0 ? breadcrumbs : data ? [{ id: '', name: data.name }] : [];

  async function downloadPublicSelection(keys: string[]) {
    if (!token) return;
    const entries: ExplorerEntry[] = [
      ...allSubdirs.map(
        (item): ExplorerEntry => ({ id: item.id, name: item.name, kind: 'directory' }),
      ),
      ...allFiles.map(
        (item): ExplorerEntry => ({
          id: item.id,
          name: item.filename,
          size: item.size,
          url: item.url,
          kind: 'file',
        }),
      ),
    ];
    await downloadArchive(
      entries.filter((entry) => keys.includes(entry.kind + ':' + entry.id)),
      new AbortController().signal,
      {
        list: (id, filesCursor, dirsCursor) =>
          resolveDirectoryShareLink(
            token,
            {
              subDirId: id,
              filesLimit: 100,
              dirsLimit: 100,
              filesCursor,
              dirsCursor,
            },
            accessToken,
            savedPassword,
          ),
        url: async (entry) => {
          if (!entry.url) throw new Error('Ссылка на скачивание недоступна');
          return entry.url;
        },
      },
    );
  }

  const fileCount = allFiles.length + allSubdirs.length;

  return (
    <div
      className="flex flex-1 flex-col gap-4"
      onContextMenu={(event) => {
        if ((event.target as HTMLElement).closest('[data-explorer-item], button, input, a')) return;
        event.preventDefault();
        setContextMenuItem(null);
        setBackgroundMenu(true);
        setContextMenuPos({ x: event.clientX, y: event.clientY });
      }}
    >
      <SEOHead
        title={data.name + ' — общая папка'}
        description={`Общая папка · ${fileCount} элементов · Владелец: ${data.owner_username}`}
        canonical={`https://shared-space.ru/share/dir/${token}`}
      />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-theme-primary flex items-center gap-2 min-w-0">
          {data.purpose === 'image' ? (
            <Images size={28} className="text-brand shrink-0" />
          ) : (
            <Folder size={28} className="text-brand shrink-0" />
          )}
          <span className="truncate">{data.name}</span>
        </h1>
        <p className="text-sm text-theme-muted mt-0.5">Директория, полученная по ссылке</p>
      </div>

      <nav className="flex items-center gap-1 text-sm min-w-0 flex-wrap" aria-label="Breadcrumb">
        <div className="flex items-center gap-1 min-w-0 flex-wrap">
          {data.purpose !== 'image' && (
            <Link
              to={accessToken ? '/dashboard' : '/'}
              className="text-theme-secondary hover:text-brand transition-colors shrink-0"
            >
              <Home size={14} />
            </Link>
          )}
          {crumbs.map((crumb, i) => {
            const isLast = i === crumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                {(i > 0 || data.purpose !== 'image') && (
                  <ChevronRight size={14} className="text-theme-muted shrink-0" />
                )}
                {isLast ? (
                  <span className="text-theme-primary font-medium truncate max-w-[200px]">
                    {crumb.name}
                  </span>
                ) : (
                  <button
                    onClick={() => handleBreadcrumbClick(i)}
                    className="text-theme-secondary hover:text-brand transition-colors truncate max-w-[150px]"
                  >
                    {crumb.name}
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </nav>

      {allSubdirs.length === 0 && allFiles.length === 0 && (
        <EmptyState icon={<Folder size={24} />} description="Директория пуста" />
      )}

      <SelectableExplorer
        key={data.id}
        keys={[
          ...allSubdirs.map((item) => 'directory:' + item.id),
          ...allFiles.map((item) => 'file:' + item.id),
        ]}
        operations={[{ kind: 'download', label: 'Скачать', run: downloadPublicSelection }]}
        toolbar={(selectAll) => (
          <div
            role="group"
            aria-label="Управление содержимым папки"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            {selectAll}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {token && (
                <CopyToStorageButton
                  source={{ share_token: token, directory_id: subDirId || undefined }}
                  password={savedPassword}
                />
              )}

              <DirectoryViewControls
                sort={selectedSort}
                onSortChange={(value) => setDirectorySort(sortScope, value)}
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
                showViewToggle={
                  data.purpose !== 'video' &&
                  data.purpose !== 'image' &&
                  data.purpose !== 'audio' &&
                  fileCount > 0
                }
              />
              {data.purpose === 'audio' &&
                allFiles.some((file) => file.mime_type.startsWith('audio/')) && (
                  <button
                    type="button"
                    className="rounded-theme bg-brand px-4 py-2 max-md:min-h-11 text-sm font-medium text-theme-on-brand hover:bg-brand-hover motion-safe:transition-transform motion-safe:active:scale-95"
                    onClick={() => {
                      const first = allFiles.find((file) => file.mime_type.startsWith('audio/'));
                      if (first) playTrack(publicTrack(first));
                    }}
                  >
                    Слушать
                  </button>
                )}
            </div>
          </div>
        )}
      >
        {(wrap) => {
          const folders = allSubdirs.map((subdir) =>
            wrap(
              'directory:' + subdir.id,
              data.purpose === 'audio' ? 'grid' : viewMode,
              data.purpose === 'audio' || viewMode === 'grid' ? (
                <FolderGridItem
                  videoDate={
                    data.purpose === 'video' ? subdir.updated_at || subdir.created_at : undefined
                  }
                  key={subdir.id}
                  id={subdir.id}
                  sizeBytes={subdir.size_bytes}
                  name={subdir.name}
                  coverUrl={subdir.cover_url}
                  isPlaylist={data.purpose === 'audio'}
                  isPhotoFolder={data.purpose === 'image'}
                  to="#"
                  onClick={handleNavigate}
                  onContextMenu={(e, id) => handleContextMenu(e, id, 'dir')}
                  onShare={(id) => handleCopyLink(id, 'dir')}
                />
              ) : (
                <FolderItem
                  isVideoFolder={data.purpose === 'video'}
                  dates={
                    subdir.created_at && subdir.updated_at
                      ? { createdAt: subdir.created_at, updatedAt: subdir.updated_at }
                      : undefined
                  }
                  key={subdir.id}
                  id={subdir.id}
                  sizeBytes={subdir.size_bytes}
                  name={subdir.name}
                  coverUrl={subdir.cover_url}
                  isPlaylist={data.purpose === 'audio'}
                  isPhotoFolder={data.purpose === 'image'}
                  to="#"
                  onClick={handleNavigate}
                  onContextMenu={(e, id) => handleContextMenu(e, id, 'dir')}
                  onShare={(id) => handleCopyLink(id, 'dir')}
                />
              ),
            ),
          );
          const files =
            data.purpose === 'image'
              ? []
              : allFiles.map((file) => {
                  const iconType = resolveFileIconType(file.mime_type, file.extension);
                  return wrap(
                    'file:' + file.id,
                    data.purpose === 'audio' ? 'list' : viewMode,
                    data.purpose !== 'audio' && viewMode === 'grid' ? (
                      <FileGridItem
                        videoDate={data.purpose === 'video' ? file.created_at : undefined}
                        videoSrc={iconType === 'video' ? file.url : undefined}
                        key={file.id}
                        id={file.id}
                        name={file.filename}
                        coverUrl={file.cover_url ?? data.cover_url}
                        size={formatFileSize(file.size)}
                        type={iconType}
                        to="#"
                        onClick={(id) => {
                          const f = allFiles.find((x) => x.id === id);
                          if (f) handleFileClick(f);
                        }}
                        onContextMenu={(e, id) => handleContextMenu(e, id, 'file')}
                        onShare={(id) => handleCopyLink(id, 'file')}
                        onDownload={(id) => {
                          const f = allFiles.find((x) => x.id === id);
                          if (f) handleDownload(f.url, f.filename);
                        }}
                      />
                    ) : (
                      <FileItem
                        dates={
                          data.purpose !== 'audio' && file.updated_at
                            ? { createdAt: file.created_at, updatedAt: file.updated_at }
                            : undefined
                        }
                        key={file.id}
                        id={file.id}
                        name={file.filename}
                        coverUrl={file.cover_url ?? data.cover_url}
                        type={iconType}
                        date={formatDate(file.created_at)}
                        size={formatFileSize(file.size)}
                        to="#"
                        onPlaybackToggle={
                          data.purpose === 'audio' && iconType === 'audio'
                            ? () => toggleTrack(publicTrack(file))
                            : undefined
                        }
                        playbackSelected={
                          playbackTrack?.id === file.id && !!playbackTrack.publicPath
                        }
                        playing={
                          playbackActive &&
                          playbackTrack?.id === file.id &&
                          !!playbackTrack.publicPath
                        }
                        onClick={(id) => {
                          const f = allFiles.find((x) => x.id === id);
                          if (f) handleFileClick(f);
                        }}
                        onContextMenu={(e, id) => handleContextMenu(e, id, 'file')}
                        onShare={(id) => handleCopyLink(id, 'file')}
                        onDownload={(id) => {
                          const f = allFiles.find((x) => x.id === id);
                          if (f) handleDownload(f.url, f.filename);
                        }}
                      />
                    ),
                  );
                });
          return (
            <>
              {viewMode === 'list' &&
              data.purpose !== 'audio' &&
              data.purpose !== 'image' &&
              fileCount > 0 ? (
                <DirectoryContentsView
                  viewMode="list"
                  sort={selectedSort}
                  onSortChange={(value) => setDirectorySort(sortScope, value)}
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
                  {folders}
                  {files}
                </DirectoryContentsView>
              ) : (
                <>
                  {allSubdirs.length > 0 && (
                    <ItemGroup
                      videoLayout={data.purpose === 'video' ? 'folders' : undefined}
                      title={
                        data.purpose === 'audio' || data.purpose === 'video' ? 'Плейлисты' : 'Папки'
                      }
                      viewMode={data.purpose === 'audio' ? 'grid' : viewMode}
                      hasMore={hasMoreDirs}
                      isLoadingMore={isLoadingMoreDirs}
                      sentinelRef={dirsSentinelRef}
                    >
                      {folders}
                    </ItemGroup>
                  )}
                  {data.purpose !== 'image' && allFiles.length > 0 && (
                    <ItemGroup
                      videoLayout={data.purpose === 'video' ? 'clips' : undefined}
                      title={
                        data.purpose === 'video'
                          ? 'Все добавленные видео'
                          : data.purpose === 'audio'
                            ? 'Треки'
                            : 'Файлы'
                      }
                      viewMode={data.purpose === 'audio' ? 'list' : viewMode}
                      hasMore={hasMoreFiles}
                      isLoadingMore={isLoadingMoreFiles}
                      sentinelRef={filesSentinelRef}
                    >
                      {files}
                    </ItemGroup>
                  )}
                </>
              )}
              {data.purpose === 'image' && allFiles.length > 0 && (
                <>
                  <PhotoGallery
                    pagination={{
                      hasMore: hasMoreFiles,
                      loading: isLoadingMoreFiles,
                      load: loadMoreFiles,
                    }}
                    key={data.id}
                    photos={allFiles}
                    renderTile={(id, tile) => wrap('file:' + id, 'grid', tile)}
                    getFilePath={(photo) =>
                      `/share/dir/${token}?${new URLSearchParams({
                        ...(pathParam ? { path: pathParam } : {}),
                        file: photo.id,
                      })}`
                    }
                    getActions={({ id, url, filename }) => ({
                      onDownload: url ? () => void handleDownload(url, filename) : undefined,
                      onShare: () => handleCopyLink(id, 'file'),
                      shareLabel: 'Скопировать ссылку',
                    })}
                  />
                  {hasMoreFiles && <div ref={filesSentinelRef} />}
                  {isLoadingMoreFiles && <p role="status">Загрузка фотографий…</p>}
                </>
              )}
            </>
          );
        }}
      </SelectableExplorer>

      <ContextMenu
        isOpen={!!contextMenuItem || backgroundMenu}
        onClose={closeContextMenu}
        position={contextMenuPos}
      >
        {backgroundMenu && (
          <>
            <DirectorySortMenuItems
              value={selectedSort}
              onChange={(value) => {
                setDirectorySort(sortScope, value);
                closeContextMenu();
              }}
            />
            {data.purpose !== 'video' && data.purpose !== 'image' && data.purpose !== 'audio' && (
              <>
                <div role="separator" className="my-1 border-t border-theme" />
                {(['grid', 'list'] as const).map((mode) => {
                  const Icon = mode === 'grid' ? Grid3X3 : List;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="menuitemradio"
                      aria-checked={viewMode === mode}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-theme-secondary hover:bg-theme-hover focus-visible:bg-theme-hover max-sm:min-h-11"
                      onClick={() => {
                        handleViewModeChange(mode);
                        closeContextMenu();
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                      {mode === 'grid' ? 'Сетка' : 'Список'}
                    </button>
                  );
                })}
              </>
            )}
          </>
        )}
        {contextMenuItem?.type === 'file' && (
          <>
            <button
              type="button"
              onClick={() => {
                const file = allFiles.find((f) => f.id === contextMenuItem?.id);
                if (file) handleDownload(file.url, file.filename);
                closeContextMenu();
              }}
              className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
            >
              <Download size={18} className="group-hover:text-brand transition-colors sm:size-4" />
              Скачать файл
            </button>
            <div className="border-t border-theme my-1" />
          </>
        )}
        {!backgroundMenu && (
          <button
            type="button"
            onClick={() => {
              if (contextMenuItem) handleCopyLink(contextMenuItem.id, contextMenuItem.type);
            }}
            className="group flex items-center gap-3 w-full px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover transition-colors sm:px-3 sm:py-2 sm:text-sm"
          >
            <LinkIcon
              size={18}
              className="group-hover:text-green-500 transition-colors sm:size-4"
            />
            Копировать ссылку
          </button>
        )}
      </ContextMenu>
    </div>
  );
};

export default SharedDirectoryPage;
