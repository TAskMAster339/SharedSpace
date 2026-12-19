import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MonitorSmartphone } from 'lucide-react';
import { create } from 'zustand';
import { media, deviceID } from '../api/media';
import { useAuthStore } from '../store/authStore';
import {
  advanceTrack,
  pauseTrack,
  playTrack,
  queueOrder,
  restoreOrder,
  seekTrack,
  setTrackVolume,
  useAudioPlayback,
} from '../store/audioPlaybackStore';
import { getFileContentUrl, getFileMetadata } from '../api/files';
import { useToastStore } from '../hooks/useToast';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
type Device = {
  Device: string;
  Name: string;
  File: string;
  Audio: boolean;
  Playing: boolean;
  Volume: number;
  Position: number;
  ID: string;
  Command: string;
  Order: string[];
  Shuffle: boolean;
  Repeat: string;
  FavoriteCursor: string;
};
type Response = { List: Device[] | null; Pending?: Device };
const store = create<{ list: Device[] }>(() => ({ list: [] }));
const video = () => document.querySelector<HTMLVideoElement>('video[data-file]');
const audio = () => document.querySelector<HTMLAudioElement>('audio[data-personal-audio]');
function snapshot() {
  const v = video(),
    track = useAudioPlayback.getState().track;
  const el = v ?? audio();
  return {
    Name: (navigator.platform || 'Браузер').slice(0, 30) + ' · ' + deviceID().slice(0, 4),
    Device: deviceID(),
    File: v ? v.dataset.file : track && !track.publicPath ? track.id : undefined,
    Audio: !v,
    Position: el?.currentTime || 0,
    Volume: el?.volume ?? 1,
    Playing: !!el && !el.paused,
  };
}
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
function message(text: string) {
  useToastStore.getState().showToast(text, 'info');
}
export function DeviceEngine() {
  const user = useAuthStore((s) => s.user?.id);
  const navigate = useNavigate();
  const route = React.useRef(navigate);
  useEffect(() => {
    route.current = navigate;
  }, [navigate]);
  useEffect(() => {
    if (!user || !crypto.randomUUID) return;
    const tab = crypto.randomUUID(),
      key = 'media-owner:' + user;
    let live = true,
      handling = '',
      ack = { ID: '', Command: '' },
      last = 0;
    const own = () => live && localStorage.getItem(key)?.split(':')[0] === tab;
    const take = () => localStorage.setItem(key, tab + ':' + Date.now());
    const pause = () => {
      video()?.pause();
      if (audio() && !audio()?.paused) pauseTrack();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      if (e.newValue && !own()) pause();
      else if (!e.newValue && !localStorage.getItem(key)) void refresh(true);
    };
    async function execute(d: Device) {
      const token = useAuthStore.getState().accessToken;
      if (!token || !own()) throw Error();
      if (d.Command === 'prepare' || d.Command === 'start') {
        const [file, { url }] = await Promise.all([
          getFileMetadata(token, d.File),
          getFileContentUrl(token, d.File),
        ]);
        if (!own() || !file.mime_type.startsWith(d.Audio ? 'audio/' : 'video/')) throw Error();
        if (d.Command === 'prepare') {
          const probe = document.createElement(d.Audio ? 'audio' : 'video');
          probe.preload = 'metadata';
          try {
            await new Promise<void>((resolve, reject) => {
              const timer = window.setTimeout(() => reject(Error()), 5000);
              probe.onloadedmetadata = () => {
                window.clearTimeout(timer);
                resolve();
              };
              probe.onerror = () => {
                window.clearTimeout(timer);
                reject(Error());
              };
              probe.src = url;
            });
          } finally {
            probe.onloadedmetadata = null;
            probe.onerror = null;
            probe.removeAttribute('src');
            probe.load();
          }
          return;
        }
        if (d.Audio) {
          pause();
          restoreOrder(d.Order || [], d);
          playTrack(
            {
              id: file.id,
              name: file.filename,
              directoryId: file.directory_id,
              favoriteCursor: d.FavoriteCursor || undefined,
              cover: file.cover_url,
              src: url,
            },
            true,
            false,
          );
          seekTrack(d.Position);
          if (d.Playing) await audio()!.play();
        } else {
          route.current('/files/' + file.id);
          for (let i = 0; i < 60 && own() && video()?.dataset.file !== file.id; i++)
            await wait(100);
          const el = video();
          if (!own() || !el || el.dataset.file !== file.id) throw Error();
          el.currentTime = d.Position;
          if (d.Playing) await el.play();
        }
        return;
      }
      const el = video() ?? audio();
      const file = snapshot().File;
      if (!el || !file) throw Error();
      if (d.Command !== 'pause') {
        await getFileMetadata(token, file);
        if (!own() || file !== snapshot().File) throw Error();
      }
      switch (d.Command) {
        case 'pause':
          pause();
          break;
        case 'play':
          await el.play();
          break;
        case 'seek':
          el.currentTime = d.Position;
          break;
        case 'volume':
          if (el === audio()) setTrackVolume(d.Volume);
          else el.volume = d.Volume;
          break;
        case 'previous':
        case 'next':
          if (el === audio()) await advanceTrack(d.Command === 'next' ? 1 : -1);
          else {
            const button = el.parentElement?.parentElement?.querySelector<HTMLButtonElement>(
              d.Command === 'next'
                ? '[aria-label="Следующее видео"]'
                : '[aria-label="Предыдущее видео"]',
            );
            if (!button) throw Error();
            button.click();
          }
          break;
        default:
          throw Error();
      }
    }
    async function refresh(beat = false) {
      if (!live) return;
      const stamp = Number(localStorage.getItem(key)?.split(':')[1] || 0);
      if (beat && (own() || Date.now() - stamp > 18000)) take();
      const n = ++last;
      try {
        const result = await media<Response>(beat && own() ? 'heartbeat' : 'devices', {
          ...snapshot(),
          ...ack,
        });
        if (!live) return;
        if (n === last) store.setState({ list: result.List ?? [] });
        const d = result.Pending;
        if (!d || !own() || handling) return;
        handling = d.ID;
        try {
          if (d.ID !== ack.ID) {
            try {
              await execute(d);
              ack = { ID: d.ID, Command: 'ok' };
            } catch {
              ack = { ID: d.ID, Command: 'error' };
              message('Команда не выполнена. Проверьте плеер и разрешение на воспроизведение.');
            }
          }
          if (own()) await media('ack', { ...snapshot(), ...ack });
        } finally {
          handling = '';
        }
      } catch {
        return;
      }
    }
    const started = (e: Event) => {
      if (e.target === audio() || e.target === video()) {
        take();
        void refresh(true);
      }
    };
    const sync = () => void refresh();
    const release = () => {
      if (own()) localStorage.removeItem(key);
    };
    void refresh(true);
    const timer = window.setInterval(() => void refresh(true), 8000);
    document.addEventListener('play', started, true);
    window.addEventListener('storage', onStorage);
    window.addEventListener('media-sync', sync);
    const disconnect = () => {
      if (own()) {
        release();
        void media('disconnect', { Device: deviceID() }, true).catch(() => {});
      }
    };
    window.addEventListener('pagehide', disconnect);
    return () => {
      release();
      live = false;
      store.setState({ list: [] });
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('media-sync', sync);
      document.removeEventListener('play', started, true);
    };
  }, [user]);
  return null;
}
export function Devices() {
  const list = store((s) => s.list);
  const [open, setOpen] = useState(false);
  const [target, select] = useState('');
  const [busy, setBusy] = useState(false);
  const selected = list.find((d) => d.Device === target);
  const [position, setPosition] = useState(0);
  async function command(Command: string, data: object = {}) {
    const ID = crypto.randomUUID(),
      Device = deviceID();
    await media('command', { Device, Target: target, Command, ID, ...data });
    for (let i = 0; i < 100; i++) {
      const response = store.getState().list.find((d) => d.Device === target && d.ID === ID);
      if (response) {
        if (response.Command === 'ok') return;
        throw Error();
      }
      await wait(100);
    }
    throw Error();
  }
  async function run(action: string, data: object = {}) {
    setBusy(true);
    try {
      if (action === 'transfer') {
        const current = snapshot();
        if (!current.File) throw Error();
        await command('prepare', current);
        if (snapshot().File !== current.File) throw Error();
        const { repeat, shuffle, track } = useAudioPlayback.getState();
        const start = {
          ...snapshot(),
          ...(current.Audio
            ? {
                Order: queueOrder(),
                Shuffle: shuffle,
                Repeat: repeat,
                FavoriteCursor: track?.favoriteCursor,
              }
            : {}),
        };
        if (current.Audio) pauseTrack();
        else video()?.pause();
        await command('start', start);
        message('Воспроизведение передано');
      } else await command(action, data);
    } catch {
      message('Не удалось выполнить команду. Проверьте подключение устройства.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="rounded-theme p-2 text-theme-secondary hover:bg-theme-hover"
        aria-label="Устройства воспроизведения"
        title="Устройства воспроизведения"
        onClick={() => {
          setOpen(true);
          window.dispatchEvent(new Event('media-sync'));
        }}
      >
        <MonitorSmartphone size={19} />
      </button>
      <Modal native isOpen={open} onClose={() => setOpen(false)} title="Устройства воспроизведения">
        <div className="space-y-3 text-sm text-theme-primary">
          {open &&
            list.map((d) => (
              <button
                type="button"
                key={d.Device}
                className="flex w-full items-center justify-between rounded-theme border border-theme p-3 hover:bg-theme-hover aria-pressed:border-brand"
                disabled={busy || d.Device === deviceID()}
                aria-pressed={d.Device === target}
                onClick={() => {
                  select(d.Device);
                  setPosition(Math.floor(d.Position));
                }}
              >
                {d.Name}
                <span className="text-theme-secondary">
                  {d.Device === deviceID() ? 'Это устройство' : d.Playing ? 'Играет' : 'Ожидает'}
                </span>
              </button>
            ))}
          {list.length < 2 && (
            <p>Откройте SharedSpace на другом устройстве под этим же аккаунтом.</p>
          )}
          {selected && (
            <fieldset disabled={busy} className="space-y-3">
              <div className="flex flex-wrap gap-1">
                {[
                  ['previous', 'Назад'],
                  ['play', 'Играть'],
                  ['pause', 'Пауза'],
                  ['next', 'Далее'],
                ].map(([key, title]) => (
                  <Button key={key} variant="secondary" size="sm" onClick={() => void run(key)}>
                    {title}
                  </Button>
                ))}
              </div>
              <label className="flex gap-2">
                Громкость
                <input
                  key={target}
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={selected.Volume}
                  onPointerUp={(e) => void run('volume', { Volume: +e.currentTarget.value })}
                  onKeyUp={(e) => void run('volume', { Volume: +e.currentTarget.value })}
                />
              </label>
              <div className="flex gap-2">
                <input
                  className="w-24 rounded-theme border border-theme bg-theme-secondary p-2"
                  aria-label="Секунды"
                  type="number"
                  min={0}
                  value={position}
                  onChange={(e) => setPosition(+e.target.value)}
                />
                <Button
                  variant="secondary"
                  onClick={() => void run('seek', { Position: position })}
                >
                  Перейти к секунде
                </Button>
              </div>
              <Button disabled={!snapshot().File || busy} onClick={() => void run('transfer')}>
                Передать воспроизведение сюда
              </Button>
            </fieldset>
          )}
        </div>
      </Modal>
    </>
  );
}
