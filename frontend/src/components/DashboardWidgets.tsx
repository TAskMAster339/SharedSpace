import React, { useState, useRef, useEffect } from 'react';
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
  X,
} from 'lucide-react';
import { WidgetLayout, Widget, MemoryFile, PinnedFolder } from '../api/dashboard';
import { apiRequest } from '../api/client';
import { useToastStore } from '../hooks/useToast';
import { resolveFileIconType } from '../utils/fileType';
import { FilePreview } from './ui/FilePreview';
import { Card, CardTitle } from './ui/Card';
import { createPortal } from 'react-dom';
import { Button } from './ui/Button';

export const titles: Record<Widget, string> = {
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
export type Side = 'left' | 'right';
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

type Change = (layout: WidgetLayout) => void;

export function WidgetGrip({
  id,
  layout,
  change,
}: {
  id: Widget;
  layout: WidgetLayout;
  change: Change;
}) {
  const cancel = useRef<() => void>();
  useEffect(() => () => cancel.current?.(), []);
  const start = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const hint = document.createElement('div');
    hint.textContent = titles[id];
    hint.className =
      'fixed z-[110] pointer-events-none rounded-theme border border-brand bg-theme-secondary px-3 py-2 text-sm text-theme-primary shadow-theme-dropdown';
    document.body.append(hint);
    let target: HTMLElement | null = null;
    let frame = 0;
    let x = e.clientX,
      y = e.clientY;
    function track() {
      hint.style.left =
        Math.max(4, Math.min(x + 10, window.innerWidth - hint.offsetWidth - 4)) + 'px';
      hint.style.top = y + 12 + 'px';
      const element = document.elementFromPoint(x, y);
      const next = element?.closest<HTMLElement>('[data-widget-side]') ?? null;
      if (target !== next) {
        target?.removeAttribute('data-widget-hover');
        target = next;
        target?.setAttribute('data-widget-hover', 'true');
      }
      const panel = element?.closest<HTMLElement>('[data-widget-scroll]');
      const bounds = panel?.getBoundingClientRect();
      const delta =
        y < (bounds?.top ?? 0) + 40
          ? -10
          : y > (bounds?.bottom ?? window.innerHeight) - 40
            ? 10
            : 0;
      if (delta) (panel ?? window).scrollBy(0, delta);
    }
    function loop() {
      track();
      frame = requestAnimationFrame(loop);
    }
    function move(ev: PointerEvent) {
      if (ev.pointerId === e.pointerId) {
        x = ev.clientX;
        y = ev.clientY;
      }
    }
    function end() {
      cancelAnimationFrame(frame);
      target?.removeAttribute('data-widget-hover');
      hint.remove();
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('lostpointercapture', end);
      window.removeEventListener('blur', end);
      window.removeEventListener('keydown', escape, true);
      cancel.current = undefined;
    }
    function escape(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        end();
      }
    }
    function finish(ev: PointerEvent) {
      move(ev);
      track();
      end();
      const side = target?.dataset.widgetSide as Side | undefined;
      if (!side) return;
      const at = target?.dataset.widgetId as Widget | undefined;
      if (at !== id)
        change(moveWidget(layout, id, side, at ? layout[side].indexOf(at) : layout[side].length));
    }
    cancel.current = end;
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', end);
    window.addEventListener('keydown', escape, true);
    loop();
  };
  return (
    <span
      title={'Перетащить: ' + titles[id]}
      className="inline-flex min-h-9 w-7 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-theme text-theme-secondary hover:bg-theme-hover hover:text-brand active:cursor-grabbing"
      onPointerDown={start}
    >
      <GripVertical size={17} />
    </span>
  );
}

export function WidgetSettings({
  draft,
  setDraft,
  token,
  close,
  saved,
}: {
  draft: WidgetLayout;
  setDraft: Change;
  token: string;
  close: () => void;
  saved: Change;
}) {
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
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
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pending) closeRef.current();
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [pending]);
  return createPortal(
    <aside
      aria-label="Виджеты дашборда"
      tabIndex={-1}
      ref={panel}
      className="dashboard-settings fixed inset-x-0 bottom-0 z-[70] flex max-h-[50dvh] flex-col rounded-t-theme border border-theme bg-theme-secondary text-theme-primary shadow-theme-dropdown outline-none min-[1100px]:inset-y-0 min-[1100px]:left-auto min-[1100px]:max-h-none min-[1100px]:w-[22rem] min-[1100px]:rounded-none"
    >
      <div className="flex items-center justify-between border-b border-theme px-4 py-3">
        <h2 className="text-lg font-semibold">Виджеты</h2>
        <button
          className={iconButton}
          disabled={pending}
          onClick={close}
          aria-label="Закрыть настройки"
        >
          <X size={18} />
        </button>
      </div>
      <div data-widget-scroll="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
        <p className="mb-3 text-sm text-theme-secondary">
          Перетащите виджет здесь или на дашборде. Снимите отметку, чтобы скрыть его.
        </p>
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          {(['left', 'right'] as const).map((side) => {
            const other = side === 'left' ? 'right' : 'left';
            const Across = side === 'left' ? ArrowRight : ArrowLeft;
            return (
              <div
                key={side}
                data-widget-side={side}
                className="rounded-theme bg-theme-tertiary p-1.5"
              >
                <h3 className="px-2 py-2 text-sm font-medium">
                  {side === 'left' ? 'Левая колонка' : 'Правая колонка'}
                </h3>
                {draft[side].map((id, i) => {
                  const title = titles[id],
                    hidden = draft.hidden.includes(id);
                  return (
                    <div
                      key={id}
                      data-widget-side={side}
                      data-widget-id={id}
                      className="mb-1 flex min-h-12 items-center rounded-theme border border-theme bg-theme-secondary pr-1 text-sm"
                    >
                      <WidgetGrip id={id} layout={draft} change={setDraft} />
                      <label className="flex min-w-0 flex-1 items-center gap-2 py-1">
                        <input
                          className="size-4 shrink-0 cursor-pointer accent-brand"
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
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-theme p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <button
          className={iconButton + ' mr-auto'}
          title="Сбросить"
          aria-label="Сбросить"
          disabled={pending}
          onClick={() => setDraft(defaults)}
        >
          <RotateCcw size={17} />
        </button>
        <Button disabled={pending} variant="secondary" onClick={close}>
          Отмена
        </Button>
        <Button disabled={pending} onClick={() => void save()}>
          Сохранить
        </Button>
      </div>
    </aside>,
    document.body,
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
  const [expanded, setExpanded] = useState(false);
  const limit = 6;
  const visible = expanded ? items : items.slice(0, limit);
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
      <div className="flex items-center justify-between gap-2">
        <CardTitle>Закреплённые папки</CardTitle>
        <span className="text-sm tabular-nums text-theme-secondary">{items.length}</span>
      </div>
      <div className="mt-2 grid max-h-80 grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-2 overflow-y-auto overscroll-contain">
        {visible.map((p) => {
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
      {items.length > limit && (
        <button
          className="mt-2 min-h-9 w-full rounded-theme text-sm font-medium text-brand hover:bg-theme-hover"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Свернуть' : 'Показать все (' + items.length + ')'}
        </button>
      )}
    </Card>
  );
}
