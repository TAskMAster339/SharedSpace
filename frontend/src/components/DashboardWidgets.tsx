import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  Folder,
  Users,
  PinOff,
  RotateCcw,
} from 'lucide-react';
import { WidgetLayout, Widget, MemoryFile, PinnedFolder } from '../api/dashboard';
import { apiRequest } from '../api/client';
import { useToastStore } from '../hooks/useToast';
import { resolveFileIconType } from '../utils/fileType';
import { FilePreview } from './ui/FilePreview';
import { Card, CardTitle } from './ui/Card';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';

const titles: Record<Widget, string> = {
  videos: 'Продолжить',
  sessions: 'Сейчас вместе',
  recent: 'Недавние файлы',
  activity: 'Недавняя активность',
  music: 'Музыка',
  roulette: 'Случайный файл',
  storage: 'Ваше хранилище',
  memories: 'В этот день',
  pins: 'Закреплённые папки',
};
export const defaults: WidgetLayout = {
  left: ['pins', 'videos', 'sessions', 'recent', 'activity'],
  right: ['music', 'memories', 'roulette', 'storage'],
  hidden: [],
};
type Side = 'left' | 'right';
const iconButton =
  'grid size-9 shrink-0 place-items-center rounded-theme text-theme-secondary hover:bg-theme-hover hover:text-brand disabled:opacity-30';

export function moveWidget(layout: WidgetLayout, id: Widget, side: Side, index: number) {
  const next = {
    ...layout,
    left: layout.left.filter((x) => x !== id),
    right: layout.right.filter((x) => x !== id),
  };
  next[side].splice(index, 0, id);
  return next;
}

export function WidgetSettings({
  initial,
  token,
  close,
  saved,
}: {
  initial: WidgetLayout;
  token: string;
  close: () => void;
  saved: (l: WidgetLayout) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [drag, setDrag] = useState<Widget>();
  const [pending, setPending] = useState(false);
  const save = async () => {
    setPending(true);
    try {
      await apiRequest('/dashboard/layout', { token, method: 'PUT', body: JSON.stringify(draft) });
      saved(draft);
    } catch {
      useToastStore.getState().showToast('Не удалось сохранить настройки дашборда', 'error');
      setPending(false);
    }
  };
  return (
    <Modal
      isOpen
      title="Настроить дашборд"
      maxWidth="xl"
      className="max-w-4xl"
      onClose={() => {
        if (!pending) close();
      }}
    >
      <p className="mb-3 text-sm text-theme-secondary">
        Перетащите виджеты или используйте стрелки. Снимите отметку, чтобы скрыть виджет.
      </p>
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {(['left', 'right'] as const).map((side) => {
          const other = side === 'left' ? 'right' : 'left';
          const Across = side === 'left' ? ArrowRight : ArrowLeft;
          return (
            <div
              key={side}
              className="min-w-0 rounded-theme bg-theme-tertiary p-2"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) setDraft(moveWidget(draft, drag, side, draft[side].length));
                setDrag(undefined);
              }}
            >
              <h3 className="p-2 text-sm font-medium">
                {side === 'left' ? 'Левая колонка' : 'Правая колонка'}
              </h3>
              {draft[side].map((id, i) => {
                const title = titles[id];
                const hidden = draft.hidden.includes(id);
                return (
                  <div
                    key={id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', id);
                      setDrag(id);
                    }}
                    onDragEnd={() => setDrag(undefined)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (drag) setDraft(moveWidget(draft, drag, side, i));
                      setDrag(undefined);
                    }}
                    className={
                      'mb-1 flex flex-wrap items-center justify-end rounded-theme border border-theme bg-theme-secondary p-1 text-sm ' +
                      (drag === id ? 'opacity-50' : '')
                    }
                  >
                    <GripVertical
                      className="hidden shrink-0 cursor-grab text-theme-muted sm:block"
                      size={16}
                    />
                    <label className="flex min-w-0 basis-full items-center gap-2 p-1 min-[430px]:flex-1">
                      <input
                        className="size-4 shrink-0 accent-brand"
                        type="checkbox"
                        checked={!hidden}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            hidden: hidden
                              ? draft.hidden.filter((x) => x !== id)
                              : [...draft.hidden, id],
                          })
                        }
                      />
                      <span className={hidden ? 'text-theme-muted' : ''}>{title}</span>
                    </label>
                    <button
                      className={iconButton}
                      disabled={!i}
                      aria-label={title + ' выше'}
                      onClick={() => setDraft(moveWidget(draft, id, side, i - 1))}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      className={iconButton}
                      disabled={i === draft[side].length - 1}
                      aria-label={title + ' ниже'}
                      onClick={() => setDraft(moveWidget(draft, id, side, i + 1))}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      className={iconButton}
                      aria-label={title + (side === 'left' ? ' вправо' : ' влево')}
                      onClick={() => setDraft(moveWidget(draft, id, other, draft[other].length))}
                    >
                      <Across size={16} />
                    </button>
                  </div>
                );
              })}
              {!draft[side].length && (
                <p className="p-3 text-sm text-theme-muted">Перенесите виджет сюда</p>
              )}
            </div>
          );
        })}
      </fieldset>
      <div className="sticky -bottom-6 -mx-2 mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-theme bg-theme-secondary px-2 py-2">
        <Button
          disabled={pending}
          variant="secondary"
          className="mr-auto inline-flex items-center gap-2"
          onClick={() => setDraft(defaults)}
        >
          <RotateCcw size={15} />
          Сбросить
        </Button>
        <Button disabled={pending} variant="secondary" onClick={close}>
          Отмена
        </Button>
        <Button disabled={pending} onClick={() => void save()}>
          Сохранить
        </Button>
      </div>
    </Modal>
  );
}

export function Memories({ items }: { items: MemoryFile[] }) {
  return (
    <Card className="min-w-0 p-4">
      <CardTitle>В этот день</CardTitle>
      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-3">
        {items.map((f) => (
          <Link className="min-w-0 hover:text-brand" key={f.id} to={'/files/' + f.id}>
            <span className="relative grid h-24 place-items-center overflow-hidden rounded-theme bg-theme-tertiary">
              <FilePreview
                type={resolveFileIconType(f.mime, f.name.split('.').pop() || '')}
                fileId={f.id}
                tile={f.mime.startsWith('image/')}
                fill
                size={32}
              />
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
                {new Date(f.created).getFullYear()}
              </span>
            </span>
            <span className="mt-1 block truncate text-sm" title={f.name}>
              {f.name}
            </span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

export function PinnedFolders({
  items,
  token,
  refresh,
}: {
  items: PinnedFolder[];
  token: string;
  refresh: () => void;
}) {
  const remove = async (id: string) => {
    try {
      await apiRequest('/dashboard/pins/' + id, { token, method: 'DELETE' });
      refresh();
    } catch {
      useToastStore.getState().showToast('Не удалось открепить папку', 'error');
    }
  };
  return (
    <Card className="min-w-0 p-4">
      <CardTitle>Закреплённые папки</CardTitle>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-2">
        {items.map((p) => {
          const Icon = p.shared ? Users : Folder;
          return (
            <div
              key={p.id}
              className="flex min-w-0 items-center rounded-theme bg-theme-tertiary px-1"
            >
              <Link
                to={'/directories/' + p.id}
                className="flex min-w-0 flex-1 items-center gap-2 p-3 text-sm hover:text-brand"
              >
                <Icon className="shrink-0 text-brand" size={18} />
                <span className="truncate" title={p.name}>
                  {p.name}
                </span>
              </Link>
              <button
                aria-label={'Открепить ' + p.name}
                title="Открепить"
                onClick={() => void remove(p.id)}
                className={iconButton}
              >
                <PinOff size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
