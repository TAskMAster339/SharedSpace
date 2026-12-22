import { changeOwnership } from '../api/ownership';
import { formatFileSize } from '../utils/format';
import { setStreamConnected } from '../api/media';
import { useSessionPlayer } from '../store/sessionPlayer';
import { invitePath } from './Together';
import { signalDirectoryChange } from '../hooks/useLiveDirectory';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ChevronRight,
  Clock3,
  Music2,
  Film,
  UserPlus,
  Bell,
  Check,
  CheckCheck,
  FileText,
  Users,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { API_BASE_URL, apiRequest } from '../api/client';
import { acceptInvitation, declineInvitation } from '../api/sharing';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../hooks/useToast';
import { Button } from './ui/Button';

interface Notice {
  transfer?: { id: string; size: number; count: number; expires: string };
  id: number;
  kind: string;
  title: string;
  detail: string;
  path: string;
  invitation?: string;
  seen: boolean;
  created: string;
}
interface Page {
  items: Notice[];
  next: number;
  unread: number;
  toasts: boolean;
}
const useInbox = create(() => ({ count: 0, version: 0 }));
function refresh() {
  useInbox.setState((s) => ({ version: s.version + 1 }));
}
function mark(token: string, b: { id: number } | { through: number }) {
  return apiRequest<void>('/notifications/read', { token, method: 'POST', body: JSON.stringify(b) })
    .then(refresh)
    .catch(() => {
      useToastStore.getState().showToast('Не удалось отметить уведомления', 'error');
    });
}
export function NotificationStream() {
  const token = useAuthStore((s) => s.accessToken);
  const version = useInbox((s) => s.version);
  const navigate = useNavigate();
  const pending = useRef(new Set<number>());
  useEffect(() => {
    if (!token) return;
    let active = true;
    const ids = pending.current;
    apiRequest<Page>('/notifications', { token })
      .then((page) => {
        if (!active) return;
        useInbox.setState({ count: page.unread });
        for (const n of page.items) {
          if (!ids.has(n.id) || !page.toasts || n.seen || document.hidden) continue;
          const store = useToastStore.getState();
          const id = store.showToast(
            n.detail,
            'info',
            n.path && !window.location.pathname.endsWith('/edit') ? 'Открыть' : undefined,
            () => {
              void mark(token, { id: n.id });
              if (n.kind === 'session') invitePath(n.path);
              else navigate(n.path);
            },
          );
          store.updateToast(id, {
            title: n.title,
            sessionId: n.kind === 'session' && n.path ? sessionId(n.path) : undefined,
          });
        }
        ids.clear();
      })
      .catch(() => {
        if (active) ids.clear();
      });
    return () => {
      active = false;
    };
  }, [token, version, navigate]);
  useEffect(() => {
    useInbox.setState({ count: 0 });
    if (!token) return;
    let closed = false,
      timer: number,
      socket: WebSocket,
      delay = 1000;
    const ids = pending.current;
    const connect = () => {
      const url = new URL(API_BASE_URL + '/notifications/stream', window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('files', '1');
      url.searchParams.set('media', '1');
      socket = new WebSocket(url);
      socket.onopen = () => socket.send(token);
      socket.onmessage = ({ data }) => {
        if (closed) return;
        setStreamConnected(true);
        const [kind, id] = String(data).split(':');
        if (kind === 'theme') {
          void useAuthStore.getState().refreshUser();
          return;
        }
        if (
          kind === 'plan' ||
          kind === 'subscription' ||
          kind === 'premium_expired' ||
          kind === 'sync'
        ) {
          void useAuthStore.getState().refreshUser();
          window.dispatchEvent(new Event('subscription-change'));
        }
        if (kind === 'plan') return;
        if (kind === 'ping') {
          delay = 1000;
          return;
        }
        if (kind === 'media' || kind === 'sync') window.dispatchEvent(new Event('media-sync'));
        if (kind === 'media') return;
        if (kind === 'files' || kind === 'access') {
          signalDirectoryChange(id || undefined);
          return;
        }
        if (kind === 'sync') signalDirectoryChange();
        if (id) ids.add(Number(id));
        if (['invite', 'invitations', 'sync', 'removed', 'role', 'accepted'].includes(kind))
          window.dispatchEvent(new Event('invitations'));
        if (['settings', 'sync'].includes(kind)) window.dispatchEvent(new Event('preferences'));
        refresh();
      };
      socket.onclose = () => {
        if (!closed) {
          setStreamConnected(false);
          refresh();
          timer = window.setTimeout(connect, delay);
          delay = Math.min(30000, delay * 2);
        }
      };
    };
    connect();
    const focus = () => refresh();
    window.addEventListener('focus', focus);
    return () => {
      closed = true;
      setStreamConnected(false);
      window.clearTimeout(timer);
      socket.close();
      ids.clear();
      window.removeEventListener('focus', focus);
      const store = useToastStore.getState();
      store.toasts.filter((t) => t.title).forEach((t) => store.removeToast(t.id));
    };
  }, [token]);
  return null;
}
function day(date: string) {
  const d = new Date(date);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Сегодня';
  now.setDate(now.getDate() - 1);
  return d.toDateString() === now.toDateString()
    ? 'Вчера'
    : d.toLocaleDateString('ru', { month: 'long', day: 'numeric' });
}
function sessionId(path: string) {
  return new URL(path, window.location.origin).searchParams.get('session') ?? undefined;
}

function noticeGroups(items: Notice[]) {
  const groups: Notice[][] = [];
  for (const item of items) {
    const previous = groups[groups.length - 1];
    if (
      item.kind === 'session' &&
      !item.path &&
      previous?.[0].kind === 'session' &&
      !previous[0].path &&
      day(previous[0].created) === day(item.created)
    )
      previous.push(item);
    else groups.push([item]);
  }
  return groups;
}
function noticeIcon(n: Notice) {
  if (n.kind === 'login') return ShieldCheck;
  if (n.kind === 'invite') return UserPlus;
  if (n.kind === 'session')
    return !n.path
      ? Clock3
      : /\.(mp3|wav|flac|ogg|aac|m4a|opus|aiff|wma) · /i.test(n.detail)
        ? Music2
        : Film;
  return ['rename', 'delete', 'edit'].includes(n.kind) ? FileText : Users;
}

export function NotificationBell({ leave }: { leave?: (action: () => void) => void }) {
  const joinedRoom = useSessionPlayer((s) => s.joinedRoom);
  const count = useInbox((s) => s.count);
  const version = useInbox((s) => s.version);
  const token = useAuthStore((s) => s.accessToken);
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const load = useCallback(
    async (before = 0) => {
      if (!token) return;
      const run = ++generation.current;
      setError(false);
      try {
        const result = await apiRequest<Page>(
          '/notifications?unread=' + unread + (before ? '&before=' + before : ''),
          { token },
        );
        if (run !== generation.current) return;
        useInbox.setState({ count: result.unread });
        setPage((old) =>
          before && old ? { ...result, items: [...old.items, ...result.items] } : result,
        );
      } catch {
        if (run === generation.current) setError(true);
      }
    },
    [token, unread],
  );
  useEffect(() => {
    if (open) void load();
    if (!open) generation.current++;
  }, [load, open, version]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const d = dialog.current;
    d.showModal();
    return useToastStore.getState().registerDialog(d);
  }, [open]);
  async function readRow(button: HTMLButtonElement, id: number) {
    if (!token) return;
    const row = button.closest('article');
    const animation =
      unread && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? row?.animate?.([{ opacity: 1 }, { opacity: 0, transform: 'translateX(6px)' }], {
            duration: 140,
            fill: 'forwards',
          })
        : undefined;
    await animation?.finished.catch(() => {});
    await mark(token, { id });
    animation?.cancel();
  }
  function go(path: string) {
    dialog.current?.close();
    const action = () => navigate(path);
    if (leave) leave(action);
    else action();
  }
  async function decide(id: string, action: 'cancel' | 'accept' | 'decline') {
    if (!token || busy) return;
    setBusy(true);
    try {
      await changeOwnership(token, { action, id });
      signalDirectoryChange();
      useToastStore.getState().showToast(
        {
          accept: 'Добавлено в личное хранилище',
          cancel: 'Передача отменена',
          decline: 'Вы отказались от передачи',
        }[action],
        'success',
      );
    } catch (e) {
      useToastStore
        .getState()
        .showToast(e instanceof Error ? e.message : 'Не удалось завершить передачу', 'error');
    } finally {
      setBusy(false);
      refresh();
    }
  }
  async function answer(id: string, accept: boolean) {
    if (!token) return;
    setBusy(true);
    try {
      await (accept ? acceptInvitation : declineInvitation)(token, id);
      window.dispatchEvent(new Event('invitations'));
    } catch {
      useToastStore.getState().showToast('Не удалось ответить на приглашение', 'error');
    } finally {
      setBusy(false);
      refresh();
    }
  }
  return (
    <>
      <button
        className="relative grid size-9 place-items-center rounded-theme text-theme-secondary hover:bg-theme-hover"
        aria-label={'Уведомления, непрочитанных: ' + count}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Bell size={20} />
        {count > 0 && (
          <span className="absolute -right-1 -top-0.5 min-w-4 rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <dialog
          ref={dialog}
          onClose={() => {
            setOpen(false);
            setPage(undefined);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialog.current?.close();
          }}
          aria-label="Центр уведомлений"
          className="notification-center fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-theme-secondary p-0 text-theme-primary shadow-theme-dropdown backdrop:bg-black/20 md:inset-auto md:right-6 md:top-16 md:h-auto md:w-[28rem] md:rounded-theme md:border md:border-theme md:backdrop:bg-transparent"
        >
          <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] md:max-h-[min(75dvh,42rem)]">
            <div className="flex items-center gap-2 px-4 pt-4">
              <h2 className="flex-1 text-lg font-semibold">
                Уведомления
                {count > 0 && (
                  <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-brand-light px-1.5 align-middle text-xs font-medium text-brand">
                    {count}
                  </span>
                )}
              </h2>
              <button
                className="grid size-10 place-items-center rounded-theme hover:bg-theme-hover motion-safe:transition-colors"
                aria-label="Настройки уведомлений"
                onClick={() => go('/settings#notifications')}
              >
                <Settings size={18} />
              </button>
              <button
                className="grid size-10 place-items-center rounded-theme hover:bg-theme-hover motion-safe:transition-colors"
                aria-label="Закрыть"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex items-center gap-3 border-b border-theme px-4 text-sm">
              {['Все', 'Непрочитанные'].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={unread === !!i}
                  className={
                    'py-3 border-b-2 hover:text-brand motion-safe:transition-colors ' +
                    (unread === !!i
                      ? 'border-brand text-brand'
                      : 'border-transparent text-theme-secondary')
                  }
                  onClick={() => {
                    setUnread(!!i);
                    if (unread !== !!i) setPage(undefined);
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                title="Прочитать все"
                aria-label="Прочитать все"
                className="ml-auto flex items-center gap-1 py-2 text-brand disabled:opacity-40"
                disabled={!page?.items.length || !count}
                onClick={() =>
                  token && page?.items[0] && void mark(token, { through: page.items[0].id })
                }
              >
                <CheckCheck size={18} />
                <span className="hidden sm:inline">Прочитать все</span>
              </button>
            </div>
            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3 md:flex-auto notice-list"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (page?.next && !error && el.scrollHeight - el.scrollTop - el.clientHeight < 60)
                  void load(page.next);
              }}
            >
              {error ? (
                <button className="w-full p-6 text-brand" onClick={() => void load()}>
                  Не удалось загрузить. Повторить
                </button>
              ) : !page?.items.length ? (
                <p className="p-10 text-center text-sm text-theme-secondary">
                  {!page
                    ? 'Загрузка…'
                    : unread
                      ? 'Всё прочитано'
                      : 'За последние 30 дней уведомлений нет'}
                </p>
              ) : (
                noticeGroups(page.items).map((group, i, groups) => {
                  const first = group[0];
                  const rows = group.map((n) => {
                    const joined =
                      n.kind === 'session' &&
                      n.path &&
                      joinedRoom &&
                      sessionId(n.path) === joinedRoom;
                    const Icon = noticeIcon(n);
                    return (
                      <article
                        key={n.id}
                        className={
                          'notice-row mx-2 flex items-start gap-2.5 rounded-theme px-2 py-3 hover:bg-theme-hover focus-within:bg-theme-hover motion-safe:transition-colors ' +
                          (n.seen ? '' : 'notice-new')
                        }
                      >
                        <span
                          className={
                            'grid size-9 shrink-0 place-items-center rounded-theme ' +
                            (n.kind === 'session' && !n.path
                              ? 'bg-theme-tertiary text-theme-muted'
                              : n.kind === 'login'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                : 'bg-brand-light text-brand')
                          }
                        >
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <button
                            disabled={!n.path && n.seen}
                            className="block w-full rounded-theme text-left text-sm focus-visible:outline-brand [overflow-wrap:anywhere]"
                            onClick={() => {
                              if (!n.seen && token) void mark(token, { id: n.id });
                              if (joined) {
                                dialog.current?.close();
                                invitePath(n.path);
                              } else if (n.path) go(n.path);
                            }}
                          >
                            <span className="font-semibold">{n.title}</span>
                            <span className="mt-1 block text-theme-secondary">{n.detail}</span>
                          </button>
                          {joined ? (
                            <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-brand">
                              <Check size={16} />
                              Вы в сеансе
                            </span>
                          ) : (
                            n.kind === 'session' &&
                            n.path && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    dialog.current?.close();
                                    if (token) void mark(token, { id: n.id });
                                    invitePath(n.path);
                                  }}
                                >
                                  Присоединиться
                                </Button>
                                {!n.seen && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                      if (token) void mark(token, { id: n.id });
                                    }}
                                  >
                                    Отклонить
                                  </Button>
                                )}
                              </div>
                            )
                          )}
                          {n.transfer && (
                            <div className="mt-2 text-sm text-theme-secondary">
                              <p>
                                {formatFileSize(n.transfer.size)} · Файлов: {n.transfer.count}
                              </p>
                              <p>До {new Date(n.transfer.expires).toLocaleString('ru-RU')}</p>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {n.kind === 'transfer_out' ? (
                                  <Button
                                    size="sm"
                                    disabled={busy}
                                    variant="secondary"
                                    onClick={() => void decide(n.transfer!.id, 'cancel')}
                                  >
                                    Отменить передачу
                                  </Button>
                                ) : (
                                  <>
                                    <Button
                                      size="sm"
                                      disabled={busy}
                                      onClick={() => void decide(n.transfer!.id, 'accept')}
                                    >
                                      Принять
                                    </Button>
                                    <Button
                                      size="sm"
                                      disabled={busy}
                                      variant="secondary"
                                      onClick={() => void decide(n.transfer!.id, 'decline')}
                                    >
                                      Отказаться
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                          {n.invitation && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {['Принять', 'Отклонить'].map((label, j) => (
                                <Button
                                  key={label}
                                  size="sm"
                                  disabled={busy}
                                  variant={j ? 'secondary' : 'primary'}
                                  onClick={() => void answer(n.invitation!, !j)}
                                >
                                  {label}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <time className="pt-0.5 text-xs tabular-nums text-theme-muted">
                            {new Date(n.created).toLocaleTimeString('ru', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </time>
                          {!n.seen && (
                            <button
                              aria-label="Отметить прочитанным"
                              className="group grid size-8 place-items-center rounded-theme text-brand hover:bg-brand-light"
                              onClick={(e) => void readRow(e.currentTarget, n.id)}
                            >
                              <span className="size-2 rounded-full bg-brand group-hover:hidden group-focus-visible:hidden" />
                              <Check
                                size={16}
                                className="hidden group-hover:block group-focus-visible:block"
                              />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  });
                  return (
                    <React.Fragment key={first.id}>
                      {(!i || day(first.created) !== day(groups[i - 1][0].created)) && (
                        <h3 className="px-4 pb-1 pt-4 text-xs font-medium text-theme-muted">
                          {day(first.created)}
                        </h3>
                      )}
                      {group.length === 1 ? (
                        rows
                      ) : (
                        <details className="group/history">
                          <summary className="mx-2 flex min-h-14 cursor-pointer list-none items-center gap-2.5 rounded-theme px-2 text-sm hover:bg-theme-hover motion-safe:transition-colors">
                            <span className="grid size-9 shrink-0 place-items-center rounded-theme bg-theme-tertiary text-theme-secondary">
                              <Clock3 size={18} />
                            </span>
                            <span className="flex-1 font-medium">
                              Завершённые и недоступные сеансы
                            </span>
                            <span className="text-xs tabular-nums text-theme-secondary">
                              {group.length}
                            </span>
                            {group.some((n) => !n.seen) && (
                              <span
                                aria-label="Есть непрочитанные"
                                className="size-2 rounded-full bg-brand"
                              />
                            )}
                            <ChevronRight
                              size={16}
                              className="shrink-0 text-theme-muted motion-safe:transition-transform group-open/history:rotate-90"
                            />
                          </summary>
                          {rows}
                        </details>
                      )}
                    </React.Fragment>
                  );
                })
              )}
              {page?.next ? (
                <button
                  className="w-full p-3 text-sm text-brand"
                  onClick={() => void load(page.next)}
                >
                  Показать ещё
                </button>
              ) : null}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
