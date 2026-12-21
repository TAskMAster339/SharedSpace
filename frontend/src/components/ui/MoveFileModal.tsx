import React, { useEffect, useState } from 'react';
import { X, Folder, ChevronRight, Home, Users, FolderPlus, Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { Modal } from './Modal';
import { Button } from './Button';
import { useAuthStore } from '../../store/authStore';
import { useDirectoryStore } from '../../store/directoryStore';
import { getSharedWithMeStats } from '../../api/sharing';
import {
  getDirectoryContents,
  getRootDirectoryContents,
  getDirectoryById,
  getDirectoryPath,
  createDirectory,
  updateDirectory,
  Directory,
  BreadcrumbItem,
} from '../../api/directories';
import { moveFile } from '../../api/files';
import { useToastStore } from '../../hooks/useToast';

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

interface Destination {
  folder?: Directory;
  path: BreadcrumbItem[];
  children: { id: string; name: string }[];
}

export function MoveFileModal(props: MoveFileModalProps) {
  const token = useAuthStore((s) => s.accessToken);
  if (!props.isOpen || !token) return null;
  return <MovePicker key={props.currentDirectoryId} {...props} token={token} />;
}

function MovePicker({
  token,
  native,
  onClose,
  fileId,
  fileName,
  currentDirectoryId,
  itemType = 'file',
  batch,
  onMoveComplete,
}: MoveFileModalProps & { token: string }) {
  const root = useDirectoryStore((s) => s.personalStorageId);
  const showToast = useToastStore((s) => s.showToast);
  const [target, setTarget] = useState<string | null>(currentDirectoryId || 'personal');
  const [destination, setDestination] = useState<Destination>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [moving, setMoving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState<string>();
  const busy = moving || creating;
  const folder = destination?.folder;
  const shared = target === null || !!destination?.path[0]?.is_shared;
  const excluded = batch?.folderIds ?? (itemType === 'directory' ? [fileId] : []);
  const children = destination?.children.filter((child) => !excluded.includes(child.id));
  const same = folder?.id === (currentDirectoryId === 'personal' ? root : currentDirectoryId);
  const writable =
    folder &&
    (!(batch?.hasFiles ?? itemType === 'file') || folder.permissions?.upload) &&
    (!excluded.length || folder.permissions?.create_folder) &&
    !destination.path.some((crumb) => excluded.includes(crumb.id));

  function navigate(id: string | null) {
    setFailed(false);
    setDestination(undefined);
    setName(undefined);
    setTarget(id);
    setAttempt((n) => n + 1);
  }

  useEffect(() => {
    let active = true;
    async function load(): Promise<Destination> {
      if (target === null) {
        const dirs = await getSharedWithMeStats(token);
        return {
          path: [],
          children: dirs
            .filter((d) => d.role === 'admin' || d.role === 'editor')
            .map((d) => ({ id: d.directory_id, name: d.name })),
        };
      }
      const id = target === 'personal' ? (await getRootDirectoryContents(token)).id : target;
      const [info, contents, { path }] = await Promise.all([
        getDirectoryById(token, id),
        getDirectoryContents(token, id),
        getDirectoryPath(token, id),
      ]);
      return {
        folder: info,
        path,
        children: contents.subdirectories.filter(
          (d) => info.type !== 'root' || !d.shared_directory_id,
        ),
      };
    }
    load()
      .then((result) => {
        if (active) {
          setFailed(false);
          setDestination(result);
        }
      })
      .catch(() => {
        if (active) {
          setDestination(undefined);
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [token, target, attempt]);

  async function create() {
    if (!name?.trim() || !folder?.permissions?.create_folder || busy) return;
    setCreating(true);
    try {
      const created = await createDirectory(token, {
        name: name.trim(),
        parent_id: folder.id,
        shared: false,
      });
      navigate(created.id);
      showToast('Папка создана', 'success');
    } catch {
      showToast('Не удалось создать папку', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function move() {
    if (!writable || !folder || same || busy) return;
    setMoving(true);
    try {
      if (batch) await batch.move(folder.id);
      else {
        if (itemType === 'directory')
          await updateDirectory(token, fileId, { parent_id: folder.id });
        else await moveFile(token, fileId, folder.id, { renameOnConflict: true });
        onMoveComplete?.(fileId, fileName, currentDirectoryId);
      }
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось переместить', 'error');
    } finally {
      setMoving(false);
    }
  }

  return (
    <Modal
      native={native}
      isOpen
      onClose={busy ? () => undefined : onClose}
      title={
        batch
          ? `Переместить выбранное (${batch.count})`
          : `Переместить ${itemType === 'directory' ? 'папку' : 'файл'} «${fileName}»`
      }
      className="[overflow-wrap:anywhere]"
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-theme bg-theme-tertiary p-1">
          {(
            [
              { label: 'Личное хранилище', id: root, icon: Home },
              { label: 'Общие директории', id: null, icon: Users },
            ] as const
          ).map(({ label, id, icon: Icon }) => {
            const active = shared === (id === null);
            return (
              <button
                key={label}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => navigate(id)}
                className={cn(
                  'flex min-h-12 flex-wrap items-center justify-center gap-1 rounded-theme px-1 py-2 text-sm font-medium',
                  active
                    ? 'bg-brand-light text-brand'
                    : 'text-theme-secondary hover:bg-theme-hover',
                )}
              >
                <Icon size={16} />
                {label}
              </button>
            );
          })}
        </div>
        {folder && (
          <div className="flex items-center justify-between gap-2">
            <nav
              aria-label="Путь к папке"
              className="flex min-w-0 flex-wrap items-center gap-1 text-sm"
            >
              {destination.path.map((part, index) => {
                const label = part.type === 'root' ? 'Корень' : part.name;
                return (
                  <React.Fragment key={part.id}>
                    {index > 0 && <ChevronRight size={14} className="shrink-0 text-theme-muted" />}
                    {part.id === folder.id ? (
                      <span className="font-medium text-theme-primary" aria-current="location">
                        {label}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        className="text-theme-secondary hover:text-brand hover:underline"
                        onClick={() => navigate(part.id)}
                      >
                        {label}
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
            {folder.permissions?.create_folder && (
              <button
                type="button"
                disabled={busy}
                className="rounded-theme p-2 text-theme-secondary hover:bg-theme-hover hover:text-brand"
                title="Создать папку"
                aria-expanded={name !== undefined}
                onClick={() => setName(name === undefined ? '' : undefined)}
              >
                <FolderPlus size={18} />
              </button>
            )}
          </div>
        )}
        {name !== undefined && (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input
              aria-label="Название папки"
              placeholder="Название папки"
              autoFocus
              disabled={busy}
              className="min-w-0 flex-auto rounded-theme border border-theme bg-theme-secondary p-2 text-theme-primary focus:border-brand"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  e.preventDefault();
                  setName(undefined);
                }
              }}
            />
            <Button type="submit" disabled={!name.trim() || busy}>
              Создать
            </Button>
            <button
              type="button"
              disabled={busy}
              aria-label="Отменить создание"
              className="p-2"
              onClick={() => setName(undefined)}
            >
              <X size={16} />
            </button>
          </form>
        )}
        <div className="min-h-24 max-h-[35dvh] overflow-y-auto space-y-1">
          {failed ? (
            <div role="alert" className="py-4 text-center text-sm">
              Не удалось загрузить папки.{' '}
              <button
                type="button"
                className="text-brand underline"
                onClick={() => navigate(target)}
              >
                Повторить
              </button>
            </div>
          ) : !children ? (
            <Loader2
              role="status"
              aria-label="Загрузка папок"
              className="mx-auto my-6 text-brand motion-safe:animate-spin"
            />
          ) : !children.length ? (
            <p className="py-6 text-center text-sm text-theme-secondary">
              {target === null
                ? 'Нет общих директорий с правом загрузки'
                : 'В этой папке нет доступных подпапок'}
            </p>
          ) : (
            children.map((child) => (
              <button
                type="button"
                key={child.id}
                disabled={busy}
                onClick={() => navigate(child.id)}
                className="flex w-full items-center gap-3 rounded-theme px-3 py-3 text-left text-sm text-theme-primary hover:bg-theme-hover"
              >
                {target === null ? (
                  <Users size={18} className="shrink-0 text-brand" />
                ) : (
                  <Folder size={18} className="shrink-0 text-theme-secondary" />
                )}
                <span className="flex-1">{child.name}</span>
                <ChevronRight size={16} className="shrink-0 text-theme-muted" />
              </button>
            ))
          )}
        </div>
        {shared && writable && !same && (
          <p className="text-sm text-theme-secondary">
            {folder.permissions?.delete
              ? 'Содержимое будет доступно участникам общей папки.'
              : 'Участники увидят файлы. У вас нет права переместить их обратно.'}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 border-t border-theme pt-4 sm:flex-row">
          <Button variant="secondary" onClick={onClose} disabled={busy} className="flex-1">
            Отмена
          </Button>
          <Button onClick={move} disabled={!writable || same || busy} className="flex-1">
            {moving
              ? 'Перемещение…'
              : !folder || same
                ? 'Выберите папку'
                : !writable
                  ? 'Папка недоступна'
                  : 'Переместить сюда'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
