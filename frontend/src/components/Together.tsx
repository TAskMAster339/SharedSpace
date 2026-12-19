import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Users } from 'lucide-react';
import { create } from 'zustand';
import { media, deviceID } from '../api/media';
import { ApiError } from '../api/client';
import { getFileContentUrl, getFileMetadata } from '../api/files';
import { getDirectoryById } from '../api/directories';
import { useAuthStore } from '../store/authStore';
import { useAudioPlayback, pauseTrack } from '../store/audioPlaybackStore';
import { useToastStore } from '../hooks/useToast';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

type Clip = { ID: string; Name: string; Audio: boolean };
type Room = {
  ID: string;
  Host: string;
  File: string;
  Audio: boolean;
  Playing: boolean;
  Control: boolean;
  Position: number;
  Updated: number;
  Revision: number;
  Joined: Record<string, number>;
};
type View = {
  Files: Clip[];
  Folder: string;
  Members: { ID: string; Name: string; Online: boolean }[];
  Room: Room | null;
  Now: number;
};
type Selection = { Directory: string; File?: string; Room?: string; Position?: number };
const panel = create<{ selection?: Selection; mini: boolean }>(() => ({ mini: false }));
function toast(message: string) {
  useToastStore.getState().showToast(message, 'error');
}
function open(selection: Selection) {
  const current = panel.getState().selection;
  if (current?.Room && current.Directory !== selection.Directory) {
    toast('Сначала выйдите из текущего сеанса');
    return;
  }
  panel.setState({ selection: current?.Room ? current : selection, mini: false });
}
export function invitePath(path: string) {
  const url = new URL(path, window.location.origin);
  const Room = url.searchParams.get('session');
  if (Room) open({ Directory: url.pathname.split('/').pop()!, Room });
}
export function togetherAction(Directory: string, File: string, audio: boolean) {
  return {
    label: audio ? 'Слушать вместе' : 'Смотреть вместе',
    run: () =>
      open({
        Directory,
        File,
        Position: audio
          ? useAudioPlayback.getState().track?.id === File
            ? useAudioPlayback.getState().position
            : 0
          : (document.querySelector<HTMLVideoElement>('video[data-file="' + File + '"]')
              ?.currentTime ?? 0),
      }),
  };
}
export function TogetherButton({
  file,
  audio = false,
  dir,
}: {
  file: string;
  audio?: boolean;
  dir?: string;
}) {
  const token = useAuthStore((s) => s.accessToken);
  const [shared, setShared] = useState<string>();
  useEffect(() => {
    let live = true;
    setShared(undefined);
    if (token && !dir)
      void getFileMetadata(token, file)
        .then((f) => getDirectoryById(token, f.directory_id))
        .then((d) => {
          if (live && d.shared_directory_id) setShared(d.id);
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [file, token, dir]);
  if (!dir && !shared) return null;
  const action = togetherAction(dir || shared!, file, audio);
  return (
    <button
      type="button"
      className="shrink-0 rounded-theme p-2 hover:text-brand"
      title={action.label}
      aria-label={action.label}
      onClick={action.run}
    >
      <Users size={19} />
    </button>
  );
}
export function SessionBanner({ directory }: { directory: string }) {
  const [view, setView] = useState<View>();
  const selection = panel((s) => s.selection);
  useEffect(() => {
    let active = true,
      seq = 0;
    const refresh = () => {
      const n = ++seq;
      void media<View>('inspect', { Directory: directory })
        .then((v) => {
          if (active && n === seq) setView(v);
        })
        .catch(() => {
          if (active) setView(undefined);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('media-sync', refresh);
    window.addEventListener('directory-sync', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('media-sync', refresh);
      window.removeEventListener('directory-sync', refresh);
    };
  }, [directory]);
  const room = view?.Room;
  if (!room) return null;
  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-theme bg-theme-secondary p-3 text-sm">
      <Users size={20} className="shrink-0 text-brand" />
      <div className="min-w-0 flex-1">
        <strong>
          {room.Audio ? 'Слушают вместе' : 'Смотрят вместе'} · {Object.keys(room.Joined).length}
        </strong>
        <p className="truncate text-theme-secondary">
          {view?.Files.find((f) => f.ID === room.File)?.Name || 'Выбирают файл'}
        </p>
      </div>
      <Button size="sm" onClick={() => open({ Directory: directory, Room: room.ID })}>
        {selection?.Room === room.ID ? 'Вернуться' : 'Присоединиться'}
      </Button>
    </div>
  );
}
export function Together() {
  const selection = panel((s) => s.selection);
  const user = useAuthStore((s) => s.user?.id);
  useEffect(
    () => () => {
      panel.setState({ selection: undefined, mini: false });
    },
    [user],
  );
  return user && selection ? (
    <Session key={selection.Directory} selection={selection} user={user} />
  ) : null;
}
export function positionAt(r: Pick<Room, 'Position' | 'Updated' | 'Playing'>, now: number) {
  return r.Position + (r.Playing ? Math.max(0, now - r.Updated) / 1000 : 0);
}
function Session({ selection, user }: { selection: Selection; user: string }) {
  const { Directory, File, Position = 0 } = selection;
  const mini = panel((s) => s.mini);
  const [view, setView] = useState<View>();
  const [query, search] = useState('');
  const [invite, choose] = useState<string[]>([]);
  const [resume, setResume] = useState(Position > 0);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.6);
  const player = useRef<HTMLMediaElement | null>(null);
  const token = useAuthStore((s) => s.accessToken);
  const room = view?.Room;
  const host = room?.Host === user;
  const control = host || room?.Control;
  const offset = useRef(0);
  const active = useRef(false);
  const epoch = useRef(0);
  const joined = useRef('');
  const lastContact = useRef(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (joined.current && Date.now() - lastContact.current > 60000) {
        toast('Потеряна связь с сеансом');
        panel.setState({ selection: undefined, mini: false });
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);
  const close = () => panel.setState({ selection: undefined, mini: false });
  const send = useCallback(
    async (action: string, data: object = {}) => {
      const n = ++epoch.current;
      const start = Date.now();
      const writing = !['inspect', 'pulse'].includes(action);
      if (writing) setBusy(true);
      try {
        const result = await media<View>(action, {
          Device: deviceID(),
          Directory,
          Room: joined.current || selection.Room,
          ...data,
        });
        if (!active.current || n !== epoch.current) return;
        if (action === 'leave' || action === 'end') {
          close();
          return;
        }
        if (action === 'create' || action === 'join') {
          pauseTrack();
          document.querySelectorAll<HTMLMediaElement>('video,audio').forEach((el) => {
            if (!el.paused) el.pause();
          });
          joined.current = result.Room!.ID;
          panel.setState({ selection: { Directory, Room: joined.current } });
        }
        if (
          joined.current &&
          (!result.Room || result.Room.ID !== joined.current || !result.Room.Joined[user])
        ) {
          toast('Сеанс завершён');
          close();
          return;
        }
        lastContact.current = Date.now();
        offset.current = result.Now - (start + Date.now()) / 2;
        setView(result);
        if (writing) {
          choose([]);
          setInviting(false);
        }
      } catch (e) {
        if (!active.current || n !== epoch.current) return;
        if (e instanceof ApiError && [403, 404].includes(e.status)) {
          toast('Доступ к сеансу закрыт');
          close();
        } else if (e instanceof ApiError && e.status === 409) {
          if (action === 'join' || action === 'pulse') {
            toast('Сеанс завершён');
            close();
          } else {
            const latest = await media<View>('inspect', { Directory }).catch(() => undefined);
            if (active.current && latest) setView(latest);
          }
        } else if (writing || (action === 'inspect' && !joined.current)) {
          toast('Не удалось обновить сеанс');
          if (action === 'inspect') close();
        }
      } finally {
        if (writing) setBusy(false);
      }
    },
    [Directory, selection.Room, user],
  );
  useEffect(() => {
    active.current = true;
    if (!joined.current) void send(selection.Room ? 'join' : 'inspect');
    return () => {
      active.current = false;
    };
  }, [send, selection.Room]);
  useEffect(() => {
    if (busy) return;
    const refresh = () => {
      if (joined.current) void send('inspect');
    };
    const timer = window.setInterval(() => void send(joined.current ? 'pulse' : 'inspect'), 10000);
    window.addEventListener('media-sync', refresh);
    window.addEventListener('directory-sync', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('media-sync', refresh);
      window.removeEventListener('directory-sync', refresh);
    };
  }, [send, busy]);
  const id = joined.current ? room?.File : undefined;
  const audio = room?.Audio;
  useEffect(() => {
    if (!id || !token) return;
    setTime(0);
    setDuration(0);
    setBlocked(false);
    let live = true;
    const el = document.createElement(audio ? 'audio' : 'video');
    if (el instanceof HTMLVideoElement) el.playsInline = true;
    el.className = 'w-full max-h-[45vh] rounded-xl bg-black';
    player.current = el;
    el.ontimeupdate = () => setTime(el.currentTime);
    el.ondurationchange = () => setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    void getFileContentUrl(token, id)
      .then(({ url }) => {
        if (live) el.src = url;
      })
      .catch(() => {
        if (live) {
          toast('Файл недоступен');
          close();
        }
      });
    return () => {
      live = false;
      player.current = null;
      el.remove();
      el.pause();
      el.removeAttribute('src');
      el.load();
    };
  }, [id, token, audio]);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = player.current;
    if (!el) return;
    el.volume = volume;
    if (holder.current && el.parentElement !== holder.current) holder.current.appendChild(el);
  }, [id, mini, volume, token, audio]);
  useEffect(() => {
    const el = player.current;
    if (!el || !room || !id) return;
    const sync = () => {
      if (!el.readyState) return;
      const target = positionAt(room, Date.now() + offset.current);
      if (el.duration && target >= el.duration) {
        if (host && !busy && room.Playing) {
          const list = view!.Files.filter((f) => f.Audio === room.Audio);
          const next = list[list.findIndex((f) => f.ID === id) + 1];
          void send('playback', {
            Revision: room.Revision,
            File: next?.ID ?? id,
            Playing: !!next,
            Position: 0,
          });
        }
        return;
      }
      if (Math.abs(el.currentTime - target) > (room.Playing ? 0.65 : 0.1)) el.currentTime = target;
      if (!room.Playing) el.pause();
      else if (el.paused && !blocked) void el.play().catch(() => setBlocked(true));
    };
    sync();
    const timer = window.setInterval(sync, 500);
    return () => window.clearInterval(timer);
  }, [room, id, host, view, send, busy, blocked, token]);
  const clip = view?.Files.find((f) => f.ID === (room?.File || File));
  const candidates =
    view?.Members.filter(
      (p) =>
        p.ID !== user && !room?.Joined[p.ID] && p.Name.toLowerCase().includes(query.toLowerCase()),
    ) ?? [];
  const stamp = (seconds: number) =>
    Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  const label = clip?.Audio ? 'Слушать вместе' : 'Смотреть вместе';
  const command = (Playing: boolean, Position: number, File = id) =>
    void send('playback', { Playing, Position, File, Revision: room?.Revision });
  const leave = () => {
    if (joined.current) panel.setState({ mini: true });
    else close();
  };
  if (mini && room)
    return (
      <Button
        className="fixed bottom-24 right-4 z-40 flex items-center gap-2 shadow-lg"
        onClick={() => panel.setState({ mini: false })}
      >
        <Users size={18} />
        Сеанс · {Object.keys(room.Joined).length}
      </Button>
    );
  return (
    <Modal
      native
      isOpen
      title={room ? 'Совместный сеанс' : label}
      onClose={leave}
      maxWidth="lg"
      className="max-sm:mb-0 max-sm:w-full max-sm:rounded-b-none"
    >
      <div className="space-y-4 text-sm text-theme-primary">
        {!view ? (
          'Загрузка…'
        ) : (
          <>
            <p className="truncate font-medium">{clip?.Name || 'Выберите другой файл'}</p>
            <p className="truncate text-theme-secondary">{view.Folder}</p>
            {room && !joined.current ? (
              <Button onClick={() => void send('join', { Room: room.ID })}>
                Присоединиться к текущему сеансу
              </Button>
            ) : (
              <>
                {room ? (
                  <>
                    <div ref={holder} />
                    {blocked && (
                      <Button
                        onClick={() => {
                          void player.current
                            ?.play()
                            .then(() => setBlocked(false))
                            .catch(() => toast('Нажмите ещё раз для запуска'));
                        }}
                      >
                        Включить воспроизведение
                      </Button>
                    )}
                    <div className="flex items-center gap-3">
                      <Button
                        size="sm"
                        disabled={!control || busy || !id}
                        onClick={() => command(!room.Playing, time)}
                      >
                        {room.Playing ? 'Пауза' : 'Играть'}
                      </Button>
                      <input
                        className="min-w-0 flex-1 accent-brand"
                        aria-label="Позиция"
                        aria-valuetext={stamp(time)}
                        type="range"
                        min={0}
                        max={duration}
                        value={Math.min(time, duration)}
                        disabled={!control || busy}
                        onChange={(e) => command(room.Playing, +e.target.value)}
                      />
                    </div>
                    <p className="text-xs tabular-nums text-theme-secondary">
                      {stamp(time)} / {stamp(duration)}
                    </p>
                    <label className="flex gap-2">
                      Громкость
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step=".01"
                        value={volume}
                        onChange={(e) => setVolume(+e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Очередь"
                      className="w-full rounded-theme border border-theme bg-theme-secondary p-2"
                      disabled={!control || busy}
                      value={id || ''}
                      onChange={(e) => command(true, 0, e.target.value)}
                    >
                      <option disabled value="">
                        Выберите файл
                      </option>
                      {view.Files.filter((f) => f.Audio === room.Audio).map((f) => (
                        <option key={f.ID} value={f.ID}>
                          {f.Name}
                        </option>
                      ))}
                    </select>
                    <p className="break-words text-theme-secondary">
                      {view.Members.filter((p) => room.Joined[p.ID])
                        .map((p) => p.Name + (room.Host === p.ID ? ' (ведущий)' : ''))
                        .join(', ')}
                    </p>
                    {host && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label>
                          <input
                            type="checkbox"
                            checked={room.Control}
                            disabled={busy}
                            onChange={() => void send('control', { Control: !room.Control })}
                          />{' '}
                          Разрешить управление всем
                        </label>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setInviting(!inviting)}
                        >
                          Пригласить
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  Position > 0 && (
                    <label>
                      <input type="checkbox" checked={resume} onChange={() => setResume(!resume)} />{' '}
                      С текущей позиции · {stamp(Position)}
                    </label>
                  )
                )}
                {(!room || inviting) && (
                  <>
                    <p className="text-theme-secondary">
                      Войти смогут все участники папки с доступом к файлу.
                    </p>
                    <input
                      className="w-full rounded-theme border border-theme bg-theme-secondary p-2"
                      placeholder="Поиск участников"
                      aria-label="Поиск участников"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <div className="max-h-48 overflow-auto">
                      {candidates.length ? (
                        <>
                          <button
                            className="text-brand"
                            onClick={() => choose(candidates.map((p) => p.ID))}
                          >
                            Выбрать всех
                          </button>
                          {candidates.map((p) => (
                            <label key={p.ID} className="flex gap-3 py-2">
                              <input
                                type="checkbox"
                                checked={invite.includes(p.ID)}
                                onChange={(e) =>
                                  choose(
                                    e.target.checked
                                      ? [...invite, p.ID]
                                      : invite.filter((x) => x !== p.ID),
                                  )
                                }
                              />
                              <span className="min-w-0 flex-1 truncate">{p.Name}</span>
                              <span className="text-xs text-theme-secondary">
                                {p.Online ? 'В сети' : 'Не в сети'}
                              </span>
                            </label>
                          ))}
                        </>
                      ) : (
                        'Нет участников для приглашения'
                      )}
                    </div>
                    <Button
                      disabled={busy || !clip || (!!room && !invite.length)}
                      onClick={() =>
                        void send(room ? 'invite' : 'create', {
                          File,
                          Audio: clip?.Audio,
                          Invite: invite,
                          Position: resume ? Position : 0,
                        })
                      }
                    >
                      {room
                        ? 'Отправить приглашения'
                        : invite.length
                          ? 'Начать и пригласить (' + invite.length + ')'
                          : 'Начать'}
                    </Button>
                  </>
                )}
                {room && (
                  <div className="flex justify-between">
                    <Button variant="secondary" onClick={leave}>
                      Свернуть
                    </Button>
                    <Button
                      disabled={busy}
                      variant="danger"
                      onClick={() => void send(host ? 'end' : 'leave')}
                    >
                      {host ? 'Завершить для всех' : 'Выйти'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
