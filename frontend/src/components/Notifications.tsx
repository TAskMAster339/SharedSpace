import { useSessionPlayer } from '../store/sessionPlayer';
import { invitePath } from './Together';
import { signalDirectoryChange } from '../hooks/useLiveDirectory';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Bell, Check, CheckCheck, FileText, Users, Settings, ShieldCheck, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { API_BASE_URL, apiRequest } from '../api/client';
import { acceptInvitation, declineInvitation } from '../api/sharing';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../hooks/useToast';
import { Button } from './ui/Button';

interface Notice {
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
        const [kind, id] = String(data).split(':');
        if (kind === 'ping') return;
        if (kind === 'media' || kind === 'sync') window.dispatchEvent(new Event('media-sync'));
        if (kind === 'media') return;
        delay = 1000;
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
  function go(path: string) {
    dialog.current?.close();
    const action = () => navigate(path);
    if (leave) leave(action);
    else action();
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
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-theme-secondary p-0 text-theme-primary shadow-theme-dropdown backdrop:bg-black/20 md:inset-auto md:right-6 md:top-16 md:h-auto md:w-[26rem] md:rounded-theme md:border md:border-theme md:backdrop:bg-transparent"
        >
          <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] md:max-h-[min(75dvh,42rem)]">
            <div className="flex items-center gap-2 px-4 pt-4">
              <h2 className="flex-1 text-lg font-semibold">Уведомления</h2>
              <button
                className="p-2"
                aria-label="Настройки уведомлений"
                onClick={() => go('/settings#notifications')}
              >
                <Settings size={18} />
              </button>
              <button className="p-2" aria-label="Закрыть" onClick={() => dialog.current?.close()}>
                <X size={20} />
              </button>
            </div>
            <div className="flex items-center gap-3 border-b border-theme px-4 text-sm">
              {['Все', 'Непрочитанные'].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={unread === !!i}
                  className={
                    'py-3 border-b-2 ' +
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
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3 md:flex-auto"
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
                page.items.map((n, i) => {
                  const joined =
                    n.kind === 'session' &&
                    n.path &&
                    joinedRoom &&
                    sessionId(n.path) === joinedRoom;
                  const Icon =
                    n.kind === 'login'
                      ? ShieldCheck
                      : ['rename', 'delete', 'edit'].includes(n.kind)
                        ? FileText
                        : Users;
                  return (
                    <React.Fragment key={n.id}>
                      {(!i || day(n.created) !== day(page.items[i - 1].created)) && (
                        <h3 className="px-4 pb-1 pt-4 text-xs font-medium text-theme-muted">
                          {day(n.created)}
                        </h3>
                      )}
                      <article
                        className={
                          'flex items-start gap-3 px-4 py-3 ' + (n.seen ? '' : 'bg-brand/5')
                        }
                      >
                        <Icon size={18} className="mt-1 shrink-0 text-theme-secondary" />
                        <div className="min-w-0 flex-1">
                          <button
                            className="block w-full text-left text-sm [overflow-wrap:anywhere]"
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
                              <div className="mt-2 flex gap-1">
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
                          <time className="text-xs text-theme-muted">
                            {new Date(n.created).toLocaleTimeString('ru', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </time>
                          {!n.seen && (
                            <button
                              aria-label="Отметить прочитанным"
                              className="group grid size-8 place-items-center text-brand"
                              onClick={() => token && void mark(token, { id: n.id })}
                            >
                              <span className="size-2 rounded-full bg-brand group-hover:hidden" />
                              <Check size={16} className="hidden group-hover:block" />
                            </button>
                          )}
                        </div>
                      </article>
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
