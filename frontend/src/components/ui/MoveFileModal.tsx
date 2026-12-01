import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { X, Folder, ChevronRight, Home, Users, FolderPlus, Check, Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Modal } from './Modal';
import { Button } from './Button';
import { useAuthStore } from '../../store/authStore';
import { useDirectoryStore } from '../../store/directoryStore';
import { useSharedDirectories } from '../../hooks/useSharedDirectories';
import {
  getDirectoryContents,
  getDirectoryById,
  getDirectoryPath,
  createDirectory,
  DirectoryContents,
  Directory,
} from '../../api/directories';
import { moveFile } from '../../api/files';
import { updateDirectory } from '../../api/directories';
import { useToastStore } from '../../hooks/useToast';

const FolderIcon = ({ isShared, isRoot }: { isShared?: boolean; isRoot?: boolean }) => {
  if (isRoot) {
    return <Home size={18} className="text-brand" />;
  }
  if (isShared) {
    return <Users size={18} className="text-brand" />;
  }
  return <Folder size={18} className="text-theme-muted" />;
};

interface BreadcrumbItem {
  id: string;
  name: string;
  isRoot?: boolean;
  isShared?: boolean;
}

interface MoveFileModalProps {
  isOpen: boolean;
  native?: boolean;
  onClose: () => void;
  fileId: string;
  fileName: string;
  currentDirectoryId: string;
  itemType?: 'file' | 'directory';
  batch?: {
    count: number;
    hasFiles: boolean;
    folderIds: string[];
    move: (destination: string) => Promise<void>;
  };
  onMoveComplete?: (fileId: string, fileName: string, fromDirectoryId: string) => void;
}

export const MoveFileModal: React.FC<MoveFileModalProps> = ({
  isOpen,
  native,
  onClose,
  fileId,
  fileName,
  currentDirectoryId,
  itemType = 'file',
  batch,
  onMoveComplete,
}) => {
  const accessToken = useAuthStore((s) => s.accessToken);
  const { personalStorageId } = useDirectoryStore();
  const { sharedDirectories, isShared: checkIsShared, getUserRole } = useSharedDirectories();
  const showToast = useToastStore((s) => s.showToast);

  const [currentDirId, setCurrentDirId] = useState<string | null>(null);
  const [contents, setContents] = useState<DirectoryContents | null>(null);
  const [directoryInfo, setDirectoryInfo] = useState<Directory | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMoving, setIsMoving] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [selectedDirectoryId, setSelectedDirectoryId] = useState<string | null>(null);

  const isRoot = directoryInfo?.type === 'root';
  const canWrite = useMemo(() => {
    // Личное хранилище - всегда можно создавать
    if (isRoot) return true;

    // Если директория общая - проверяем роль
    if (currentDirId) {
      const role = getUserRole(currentDirId);
      // viewer не может создавать, editor и admin - могут
      return role !== 'viewer';
    }

    // По умолчанию - можно
    return true;
  }, [isRoot, currentDirId, getUserRole]);

  const loadDirectory = useCallback(
    async (dirId: string) => {
      if (!accessToken) return;

      setIsLoading(true);
      try {
        const [info, data] = await Promise.all([
          getDirectoryById(accessToken, dirId),
          getDirectoryContents(accessToken, dirId),
        ]);

        setDirectoryInfo(info);
        setContents(data);

        const { path: apiPath } = await getDirectoryPath(accessToken, dirId);
        const crumbs: BreadcrumbItem[] = apiPath.map((item) => ({
          id: item.id,
          name: item.type === 'root' ? 'Личное хранилище' : item.name,
          isRoot: item.type === 'root',
          isShared: item.is_shared,
        }));

        setBreadcrumbs(crumbs);
      } catch (err) {
        console.error('Failed to load directory:', err);
        showToast('Не удалось загрузить содержимое директории', 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [accessToken, showToast],
  );

  // Инициализация - открываем директорию, где находится файл
  useEffect(() => {
    if (!isOpen || !accessToken) return;

    const init = async () => {
      // Используем currentDirectoryId (где находится файл) как начальную директорию
      let targetId = currentDirectoryId;

      // Если currentDirectoryId не валидный, используем личное хранилище
      if (!targetId || targetId === 'personal') {
        try {
          const rootContents = await getDirectoryContents(accessToken, 'personal');
          targetId = rootContents.id;
        } catch (err) {
          showToast('Не удалось загрузить личное хранилище', 'error');
          onClose();
          return;
        }
      }

      setCurrentDirId(targetId);
      setSelectedDirectoryId(targetId);
      await loadDirectory(targetId);
    };

    init();
  }, [isOpen, accessToken, currentDirectoryId, loadDirectory, showToast, onClose]);

  const navigateTo = useCallback(
    async (dirId: string) => {
      setCurrentDirId(dirId);
      setSelectedDirectoryId(dirId);
      await loadDirectory(dirId);
    },
    [loadDirectory],
  );

  const handleCreateFolder = useCallback(async () => {
    if (!newFolderName.trim() || !accessToken || !currentDirId) return;

    setIsCreatingFolder(true);
    try {
      await createDirectory(accessToken, {
        name: newFolderName.trim(),
        parent_id: currentDirId,
        shared: false,
      });

      await loadDirectory(currentDirId);
      setNewFolderName('');
      setShowCreateFolder(false);
      showToast(`Папка «${newFolderName.trim()}» создана`, 'success');
    } catch (err) {
      console.error('Failed to create folder:', err);
      showToast('Не удалось создать папку', 'error');
    } finally {
      setIsCreatingFolder(false);
    }
  }, [newFolderName, accessToken, currentDirId, loadDirectory, showToast]);

  const batchDestinationUnavailable =
    !!batch &&
    (isLoading ||
      !directoryInfo ||
      directoryInfo.id !== selectedDirectoryId ||
      (batch.hasFiles && !directoryInfo.permissions?.upload) ||
      (batch.folderIds.length > 0 && !directoryInfo.permissions?.create_folder) ||
      breadcrumbs.some((crumb) => batch.folderIds.includes(crumb.id)));

  const handleMove = useCallback(async () => {
    if (
      !accessToken ||
      !selectedDirectoryId ||
      (!batch && !fileId) ||
      batchDestinationUnavailable ||
      isMoving
    ) {
      return;
    }

    if (selectedDirectoryId === currentDirectoryId) {
      const label = itemType === 'directory' ? 'Папка' : 'Файл';
      showToast(`${label} уже находится в этой директории`, 'info');
      onClose();
      return;
    }

    setIsMoving(true);
    try {
      if (batch) {
        await batch.move(selectedDirectoryId);
      } else if (itemType === 'directory') {
        await updateDirectory(accessToken, fileId, { parent_id: selectedDirectoryId });
      } else {
        await moveFile(accessToken, fileId, selectedDirectoryId, { renameOnConflict: true });
      }
      if (!batch) onMoveComplete?.(fileId, fileName, currentDirectoryId);
      onClose();
    } catch (err) {
      console.error('Failed to move:', err);
      const errorMsg = err instanceof Error ? err.message : 'Не удалось переместить';
      showToast(errorMsg, 'error');
    } finally {
      setIsMoving(false);
    }
  }, [
    accessToken,
    batch,
    batchDestinationUnavailable,
    isMoving,
    selectedDirectoryId,
    fileId,
    currentDirectoryId,
    fileName,
    itemType,
    showToast,
    onMoveComplete,
    onClose,
  ]);

  const rootDirectories = useMemo(() => {
    const dirs: { id: string; name: string; isRoot: boolean; isShared: boolean }[] = [];

    // Личное хранилище
    if (personalStorageId && personalStorageId !== 'personal') {
      dirs.push({
        id: personalStorageId,
        name: 'Личное хранилище',
        isRoot: true,
        isShared: false,
      });
    }

    // Общие директории, где пользователь может загружать файлы
    sharedDirectories.forEach((d) => {
      if (d.role !== 'viewer') {
        dirs.push({
          id: d.directory_id,
          name: d.name,
          isRoot: false,
          isShared: true,
        });
      }
    });

    return dirs;
  }, [personalStorageId, sharedDirectories]);

  // Фильтруем папки: исключаем текущую и недоступные для записи
  const availableFolders = useMemo(() => {
    if (!contents) return [];

    return contents.subdirectories.filter((folder) => {
      if (batch?.folderIds.includes(folder.id)) return false;
      const isShared = checkIsShared(folder.id);

      // Если директория общая и мы на корневом уровне - скрываем (она уже в списке)
      if (isShared && breadcrumbs.length <= 1) {
        return false;
      }

      if (isShared) {
        const role = getUserRole(folder.id);
        if (role === 'viewer') return false;
      }

      return true;
    });
  }, [contents, breadcrumbs, checkIsShared, getUserRole, batch]);

  if (!isOpen) return null;

  return (
    <Modal
      native={native}
      isOpen={isOpen}
      onClose={isMoving ? () => undefined : onClose}
      title={
        batch
          ? `Переместить выбранное (${batch.count})`
          : `Переместить${itemType === 'directory' ? ' папку' : ' файл'} «${fileName}»`
      }
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <nav className="flex items-center gap-1 text-sm flex-wrap">
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              const isFirst = index === 0;

              return (
                <React.Fragment key={crumb.id}>
                  {!isFirst && <ChevronRight size={14} className="text-theme-muted shrink-0" />}
                  {isLast ? (
                    <span className="text-theme-primary font-medium truncate">
                      <span className="flex items-center gap-1 min-w-0">
                        <FolderIcon isRoot={crumb.isRoot} isShared={crumb.isShared} />
                        <span className="truncate">{crumb.name}</span>
                      </span>
                    </span>
                  ) : (
                    <button
                      onClick={() => navigateTo(crumb.id)}
                      className="text-theme-secondary hover:text-brand transition-colors hover:underline cursor-pointer truncate"
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <FolderIcon isRoot={crumb.isRoot} isShared={crumb.isShared} />
                        <span className="truncate">{crumb.name}</span>
                      </span>
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {canWrite && (
            <button
              onClick={() => setShowCreateFolder(!showCreateFolder)}
              className="p-1.5 rounded-theme text-theme-muted hover:text-brand hover:bg-theme-hover transition-colors"
              title="Создать папку"
            >
              <FolderPlus size={18} />
            </button>
          )}
        </div>

        {showCreateFolder && canWrite && (
          <div className="flex items-center gap-2 bg-theme-tertiary rounded-theme p-2">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Название папки..."
              className="flex-1 px-3 py-1.5 rounded-theme border border-theme bg-theme-secondary text-sm text-theme-primary placeholder:text-theme-muted outline-none focus:border-brand transition-colors"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolder();
                if (e.key === 'Escape') setShowCreateFolder(false);
              }}
            />
            <button
              onClick={handleCreateFolder}
              disabled={!newFolderName.trim() || isCreatingFolder}
              className="px-3 py-1.5 bg-brand text-theme-on-brand rounded-theme hover:bg-brand-hover transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isCreatingFolder ? <Loader2 size={16} className="animate-spin" /> : 'Создать'}
            </button>
            <button
              onClick={() => setShowCreateFolder(false)}
              className="p-1.5 text-theme-muted hover:text-theme-primary transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 border-4 border-brand border-t-transparent rounded-[50%] animate-spin" />
          </div>
        ) : (
          <div className="space-y-1 max-h-[400px] overflow-y-auto">
            {breadcrumbs.length <= 1 && rootDirectories.length > 0 && (
              <div className="space-y-1 mb-2">
                <div className="text-xs font-medium text-theme-muted uppercase tracking-wider px-2 py-1">
                  Директории
                </div>
                {rootDirectories.map((dir) => {
                  const isCurrent = dir.id === currentDirectoryId;
                  return (
                    <button
                      key={dir.id}
                      onClick={() => {
                        setSelectedDirectoryId(dir.id);
                        navigateTo(dir.id);
                      }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 rounded-theme transition-colors text-left',
                        selectedDirectoryId === dir.id
                          ? 'bg-brand-light text-brand'
                          : 'hover:bg-theme-hover text-theme-primary',
                        isCurrent && 'opacity-50',
                      )}
                    >
                      <FolderIcon isRoot={dir.isRoot} isShared={dir.isShared} />
                      <span className="flex-1 text-sm font-medium truncate">
                        {dir.name}
                        {isCurrent && ' (текущая)'}
                      </span>
                      {selectedDirectoryId === dir.id && !isCurrent && (
                        <Check size={16} className="text-brand" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {availableFolders.length > 0 && (
              <div className="space-y-1">
                {breadcrumbs.length <= 1 && rootDirectories.length > 0 && (
                  <div className="text-xs font-medium text-theme-muted uppercase tracking-wider px-2 py-1">
                    Папки
                  </div>
                )}
                {availableFolders.map((folder) => {
                  const isShared = checkIsShared(folder.id);
                  const isSelected = selectedDirectoryId === folder.id;
                  const isCurrent = folder.id === currentDirectoryId;

                  return (
                    <button
                      key={folder.id}
                      onClick={() => {
                        setSelectedDirectoryId(folder.id);
                        navigateTo(folder.id);
                      }}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2.5 rounded-theme transition-colors text-left',
                        isSelected
                          ? 'bg-brand-light text-brand'
                          : 'hover:bg-theme-hover text-theme-primary',
                        isCurrent && 'opacity-50',
                      )}
                    >
                      <Folder
                        size={18}
                        className={isSelected ? 'text-brand' : 'text-theme-muted'}
                      />
                      <span className="flex-1 text-sm font-medium truncate">
                        {folder.name}
                        {isCurrent && ' (текущая)'}
                      </span>
                      {isShared && (
                        <span className="text-xs px-1.5 py-0.5 bg-brand/10 text-brand rounded-theme">
                          Общая
                        </span>
                      )}
                      {isSelected && !isCurrent && <Check size={16} className="text-brand" />}
                    </button>
                  );
                })}
              </div>
            )}

            {availableFolders.length === 0 && breadcrumbs.length > 1 && (
              <div className="text-center py-8 text-theme-muted text-sm">
                В этой папке нет доступных подпапок
              </div>
            )}
          </div>
        )}

        <div className="flex gap-3 pt-4 border-t border-theme">
          <Button variant="secondary" onClick={onClose} disabled={isMoving} className="flex-1">
            Отмена
          </Button>
          <Button
            variant="primary"
            onClick={handleMove}
            disabled={
              !selectedDirectoryId ||
              selectedDirectoryId === currentDirectoryId ||
              isMoving ||
              batchDestinationUnavailable
            }
            className="flex-1"
          >
            {isMoving ? (
              <>
                <Loader2 size={16} className="animate-spin mr-2" />
                Перемещение...
              </>
            ) : selectedDirectoryId === currentDirectoryId ? (
              itemType === 'directory' ? (
                'Папка уже здесь'
              ) : batch ? (
                'Выберите другую папку'
              ) : (
                'Файл уже здесь'
              )
            ) : batchDestinationUnavailable && !isLoading ? (
              'Папка недоступна'
            ) : (
              'Переместить сюда'
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
