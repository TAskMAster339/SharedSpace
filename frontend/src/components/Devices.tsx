import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDeviceDialog } from './DeviceButton';
import { useSessionPlayer } from '../store/sessionPlayer';
import { create } from 'zustand';
import { media, deviceID, streamConnected } from '../api/media';
import { useAuthStore } from '../store/authStore';
import {
  advanceTrack,
  startLocalAudio,
  clearMirror,
  mirrorTrack,
  stopTrack,
  toggleTrackMute,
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
import {
  activeDevice,
  Device,
  positionAt,
  releaseRemote,
  useRemote,
} from '../store/remotePlayback';
import { Modal } from './ui/Modal';
type Response = { List: Device[] | null; Pending?: Device; Now: number };
const store = create<{ list: Device[]; transfer?: (target: string) => void; busy?: boolean }>(
  () => ({ list: [] }),
);
const video = () => document.querySelector<HTMLVideoElement>('video[data-file]');
const audio = () => document.querySelector<HTMLAudioElement>('audio[data-personal-audio]');
let active: 'audio' | 'video' | undefined;
function snapshot() {
  const state = useAudioPlayback.getState();
  const v = video();
  const useVideo = !!v && (active === 'video' || !state.track);
  const el = useVideo ? v : audio();
  const personal =
    !useSessionPlayer.getState().joinedRoom &&
    !useRemote.getState().source &&
    !useRemote.getState().offline;
  const File = personal
    ? useVideo
      ? v?.dataset.file
      : !state.track?.publicPath
        ? state.track?.id
        : undefined
    : undefined;
  return {
    Name: (navigator.platform || 'Браузер').slice(0, 30) + ' · ' + deviceID().slice(0, 4),
    Device: deviceID(),
    File,
    Audio: !useVideo,
    Active: !!File && active === (useVideo ? 'video' : 'audio'),
    Position: !useVideo && File && !el?.hasAttribute('src') ? state.position : el?.currentTime || 0,
    Duration: Number.isFinite(el?.duration) ? el?.duration : 0,
    Rate: el?.playbackRate || 1,
    Volume: el?.volume ?? 1,
    Muted: el?.muted ?? false,
    Playing: !!File && !!el && !el.paused,
    Automatic: localStorage.getItem('video-autoplay') !== 'off',
    ...(!useVideo && File
      ? {
          Shuffle: state.shuffle,
          Repeat: state.repeat,
          Order: queueOrder().slice(0, 1000),
          FavoriteCursor: state.track?.favoriteCursor,
        }
      : {}),
  };
}
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
function message(text: string) {
  useToastStore.getState().showToast(text, 'info');
}
async function command(target: string, Command: string, data: object = {}) {
  const ID = crypto.randomUUID(),
    Device = deviceID(),
    user = useAuthStore.getState().user?.id;
  await media('command', { ...data, Device, Target: target, Command, ID });
  for (let i = 0; i < 100; i++) {
    if (user !== useAuthStore.getState().user?.id) throw Error();
    const result = store.getState().list.find((d) => d.Device === target && d.ID === ID);
    if (result) {
      if (result.Command === 'ok') return;
      throw Error();
    }
    if (i % 10 === 5) window.dispatchEvent(new Event('media-sync'));
    await wait(100);
  }
  throw Error();
}
function failure() {
  message('Не удалось выполнить команду. Проверьте подключение устройства.');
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
    let loading = '',
      lastSeen = Date.now(),
      transferring = false;
    let chain = Promise.resolve();
    const pending = new Map<string, object>();
    function send(target: string, action: string, data: object = {}) {
      const merge = action === 'volume' || action === 'seek';
      if (merge && pending.has(action)) {
        pending.set(action, data);
        return;
      }
      if (merge) pending.set(action, data);
      chain = chain
        .then(async () => {
          const payload = merge ? pending.get(action) : data;
          pending.delete(action);
          if (
            !live ||
            useRemote.getState().source?.Device !== target ||
            useSessionPlayer.getState().joinedRoom
          )
            return;
          await command(target, action, payload);
        })
        .catch(failure);
    }
    function tick() {
      const { source, received } = useRemote.getState();
      if (!source || useAudioPlayback.getState().track?.id !== source.File) return;
      const position = positionAt(source, performance.now() - received);
      useAudioPlayback.setState({
        position,
        playing: source.Playing,
        duration: source.Duration || 0,
        volume: source.Volume,
        muted: source.Muted,
        shuffle: source.Shuffle,
        repeat: source.Repeat === 'track' || source.Repeat === 'playlist' ? source.Repeat : 'off',
      });
    }
    function disconnected() {
      const { source } = useRemote.getState();
      if (!source) return;
      const state = useAudioPlayback.getState();
      if (state.track?.id !== source.File) {
        clearMirror();
        return;
      }
      useRemote.setState({
        source: undefined,
        send: undefined,
        offline: { ...source, Playing: false, Position: state.position },
      });
      useAudioPlayback.setState({ playing: false });
    }
    async function follow(result: Response) {
      if (transferring || handling) return;
      const list = result.List ?? [];
      const prev = useRemote.getState().source;
      const state = useAudioPlayback.getState();
      if (useSessionPlayer.getState().joinedRoom || state.track?.publicPath) {
        releaseRemote();
        return;
      }
      const source = activeDevice(list, deviceID());
      if (!source) {
        if (prev) {
          if (
            list.some(
              (d) => d.Device === prev.Device && (!d.File || (d.Command === 'ok' && !d.Active)),
            )
          )
            clearMirror();
          else disconnected();
        }
        return;
      }
      const local = snapshot();
      if (local.Playing || (local.Active && !source.Playing)) return;
      active = undefined;
      const received =
        performance.now() - Math.max(0, (result.Now || source.Updated) - source.Updated);
      useRemote.setState({
        source,
        received,
        offline: undefined,
        send: (action, data) => send(source.Device, action, data),
      });
      if (state.track?.id === source.File && !state.track.src) {
        tick();
        return;
      }
      const token = useAuthStore.getState().accessToken;
      if (!token || loading === source.File) return;
      loading = source.File;
      try {
        const file = await getFileMetadata(token, source.File);
        if (
          !live ||
          useRemote.getState().source?.File !== file.id ||
          useSessionPlayer.getState().joinedRoom
        )
          return;
        if (!file.mime_type.startsWith(source.Audio ? 'audio/' : 'video/')) throw Error();
        const previous = useAudioPlayback.getState().track;
        mirrorTrack({
          id: file.id,
          src: '',
          video: !source.Audio,
          name: file.filename,
          directoryId: file.directory_id,
          cover: file.cover_url,
          collection: source.Name,
          favoriteCursor: source.FavoriteCursor || undefined,
        });
        if (
          previous?.video &&
          window.location.pathname === '/files/' + previous.id &&
          previous.id !== file.id
        )
          route.current('/files/' + file.id, { replace: true });
        tick();
      } catch {
        if (live && useRemote.getState().source?.File === source.File) clearMirror();
      } finally {
        if (loading === source.File) loading = '';
      }
    }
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
      if (!token || !own() || useSessionPlayer.getState().joinedRoom) throw Error();
      if (d.Command === 'prepare' || d.Command === 'start') {
        const [file, { url }] = await Promise.all([
          getFileMetadata(token, d.File),
          getFileContentUrl(token, d.File),
        ]);
        if (
          useSessionPlayer.getState().joinedRoom ||
          !own() ||
          !file.mime_type.startsWith(d.Audio ? 'audio/' : 'video/')
        )
          throw Error();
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
        if (useRemote.getState().source || useRemote.getState().offline) clearMirror();
        active = d.Audio ? 'audio' : 'video';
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
          if (d.Rate) {
            setTrackVolume(d.Volume);
            if (d.Muted) toggleTrackMute();
          }
          if (d.Playing) await startLocalAudio();
        } else {
          pause();
          if (video()?.dataset.file !== file.id) route.current('/files/' + file.id);
          for (let i = 0; i < 60 && own() && video()?.dataset.file !== file.id; i++)
            await wait(100);
          const el = video();
          if (!own() || !el || el.dataset.file !== file.id) throw Error();
          el.currentTime = d.Position;
          if (d.Rate) {
            el.playbackRate = d.Rate;
            el.volume = d.Volume;
            el.muted = d.Muted;
          }
          if (d.Playing) await el.play();
        }
        return;
      }
      const el = snapshot().Audio ? audio() : video();
      const file = snapshot().File;
      if (!el || !file) throw Error();
      if (d.Command === 'stop') {
        active = undefined;
        if (el === audio()) stopTrack();
        else {
          el.pause();
          route.current('/dashboard');
        }
        return;
      }
      if (d.Command !== 'pause' && d.Command !== 'release') {
        await getFileMetadata(token, file);
        if (!own() || file !== snapshot().File) throw Error();
      }
      switch (d.Command) {
        case 'release':
          active = undefined;
          pause();
          break;
        case 'pause':
          pause();
          break;
        case 'play':
          if (el === audio()) await startLocalAudio();
          else await el.play();
          break;
        case 'seek':
          el.currentTime = d.Position;
          break;
        case 'mute':
          if (el === audio()) toggleTrackMute();
          else el.muted = !el.muted;
          break;
        case 'modes':
          restoreOrder(d.Shuffle === useAudioPlayback.getState().shuffle ? queueOrder() : [], d);
          break;
        case 'rate':
          el.playbackRate = d.Rate;
          break;
        case 'automatic': {
          const button = el.parentElement?.parentElement?.querySelector<HTMLButtonElement>(
            '[aria-label="Автопереход"]',
          );
          if (!button) throw Error();
          if (button.getAttribute('aria-checked') !== String(d.Automatic)) button.click();
          break;
        }
        case 'volume':
          if (el === audio()) setTrackVolume(d.Volume);
          else {
            el.muted = false;
            el.volume = d.Volume;
          }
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
            for (let i = 0; i < 60 && own(); i++) {
              const next = video();
              if (next?.dataset.file && next.dataset.file !== file && next.readyState >= 1) {
                if (next.paused) await next.play();
                return;
              }
              await wait(100);
            }
            throw Error();
          }
          break;
        default:
          throw Error();
      }
    }
    async function refresh(beat = false, notify = false) {
      if (!live) return;
      const stamp = Number(localStorage.getItem(key)?.split(':')[1] || 0);
      if (beat && (own() || Date.now() - stamp > 18000)) take();
      const n = ++last;
      try {
        const result = await media<Response>(beat && own() ? 'heartbeat' : 'devices', {
          ...snapshot(),
          ...ack,
          Notify: notify,
        });
        if (!live) return;
        if (n !== last) return;
        lastSeen = Date.now();
        store.setState({ list: result.List ?? [] });
        if (!result.Pending) void follow(result);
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
    let timerID = 0;
    function changed() {
      if (!own() || handling || transferring || useRemote.getState().source) return;
      window.clearTimeout(timerID);
      timerID = window.setTimeout(() => void refresh(true, true), 100);
    }
    const started = (e: Event) => {
      if (e.target !== audio() && e.target !== video()) return;
      if (e.type === 'play') {
        if (useRemote.getState().source) return;
        active = e.target === audio() ? 'audio' : 'video';
        take();
      }
      changed();
    };
    const events = [
      'play',
      'pause',
      'seeked',
      'volumechange',
      'ratechange',
      'durationchange',
      'ended',
    ];
    const unsubscribe = useAudioPlayback.subscribe((a, b) => {
      if (
        active &&
        (a.track?.id !== b.track?.id || a.shuffle !== b.shuffle || a.repeat !== b.repeat)
      )
        changed();
    });
    async function transfer(target: string, resuming = false) {
      if (transferring || useSessionPlayer.getState().joinedRoom) {
        store.setState({ busy: false });
        return;
      }
      const { source, offline } = useRemote.getState();
      const from = source ?? offline;
      const local = target === deviceID();
      const current = from
        ? { ...from, Position: useAudioPlayback.getState().position }
        : snapshot();
      if (!current.File) {
        store.setState({ busy: false });
        return;
      }
      transferring = true;
      try {
        const start = { ...current, Playing: resuming || current.Playing, Active: true };
        if (local) {
          take();
          const d = { ...start, Command: 'prepare' } as Device;
          await execute(d);
          if (source) {
            if (useRemote.getState().source?.File !== source.File) throw Error();
            start.Position = useAudioPlayback.getState().position;
            await command(source.Device, 'release');
          }
          await execute({ ...d, Position: start.Position, Command: 'start' });
        } else {
          await command(target, 'prepare', start);
          if (source) {
            if (useRemote.getState().source?.File !== source.File) throw Error();
            start.Position = useAudioPlayback.getState().position;
            await command(source.Device, 'release');
          } else if (!offline) {
            if (snapshot().File !== current.File) throw Error();
            start.Position = snapshot().Position;
            pause();
          }
          active = undefined;
          await command(target, 'start', start);
        }
        useDeviceDialog.setState({ open: false });
      } catch {
        failure();
      } finally {
        transferring = false;
        store.setState({ busy: false });
        void refresh(true, true);
      }
    }
    const resume = () => void transfer(deviceID(), true);
    store.setState({
      transfer: (target) => {
        store.setState({ busy: true });
        void transfer(target);
      },
    });
    window.addEventListener('media-resume', resume);
    const progress = window.setInterval(() => {
      if (Date.now() - lastSeen > 30000) disconnected();
      else tick();
    }, 250);
    let syncTimer = 0;
    const sync = () => {
      if (syncTimer) return;
      syncTimer = window.setTimeout(() => {
        syncTimer = 0;
        void refresh();
      }, 80);
    };
    const recheck = () => {
      const remote = useRemote.getState().source;
      const token = useAuthStore.getState().accessToken;
      if (remote && token)
        void getFileMetadata(token, remote.File)
          .then((file) => {
            if (
              live &&
              useRemote.getState().source?.File === file.id &&
              useAudioPlayback.getState().track?.id === file.id
            )
              useAudioPlayback.setState((s) => ({
                track: s.track && {
                  ...s.track,
                  name: file.filename,
                  directoryId: file.directory_id,
                  cover: file.cover_url,
                },
              }));
          })
          .catch((e) => {
            if (
              live &&
              [403, 404].includes(e.status) &&
              useRemote.getState().source?.File === remote.File
            )
              clearMirror();
          });
      sync();
    };
    window.addEventListener('focus', recheck);
    window.addEventListener('directory-sync', recheck);
    const release = () => {
      if (own()) localStorage.removeItem(key);
    };
    void refresh(true);
    let lastIdleBeat = Date.now();
    const timer = window.setInterval(() => {
      if (
        !own() &&
        localStorage.getItem(key) &&
        Date.now() - Number(localStorage.getItem(key)?.split(':')[1]) < 18000 &&
        !useRemote.getState().source &&
        !useDeviceDialog.getState().open
      )
        return;
      if (
        streamConnected &&
        !active &&
        !useRemote.getState().source &&
        Date.now() - lastIdleBeat < 15000
      )
        return;
      lastIdleBeat = Date.now();
      void refresh(true);
    }, 8000);
    events.forEach((name) => document.addEventListener(name, started, true));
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
      window.removeEventListener('focus', recheck);
      window.removeEventListener('directory-sync', recheck);
      live = false;
      store.setState({ list: [] });
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('media-sync', sync);
      events.forEach((name) => document.removeEventListener(name, started, true));
      window.clearInterval(progress);
      window.clearTimeout(timerID);
      window.clearTimeout(syncTimer);
      unsubscribe();
      window.removeEventListener('media-resume', resume);
      active = undefined;
      releaseRemote();
      store.setState({ transfer: undefined, busy: false });
    };
  }, [user]);
  return user && typeof crypto.randomUUID === 'function' ? <Devices key={user} /> : null;
}
function Devices() {
  const list = store((s) => s.list);
  const open = useDeviceDialog((s) => s.open);
  const shared = useSessionPlayer((s) => !!s.current);
  const { busy, transfer } = store();
  const remote = useRemote((s) => s.source);
  const offline = useRemote((s) => s.offline);
  if (!open) return null;
  const local = snapshot();
  const current = remote?.Device ?? (local.Active || local.Playing ? deviceID() : undefined);
  return (
    <Modal
      native
      isOpen={open}
      onClose={() => useDeviceDialog.setState({ open: false })}
      title="Устройства воспроизведения"
    >
      <div className="space-y-3 text-sm text-theme-primary">
        {list.map((d) => (
          <button
            type="button"
            key={d.Device}
            className="flex w-full items-center justify-between gap-3 rounded-theme border border-theme p-3 text-left enabled:hover:bg-theme-hover aria-pressed:border-brand"
            disabled={
              shared || busy || (!current && !offline && !local.File) || current === d.Device
            }
            aria-pressed={current === d.Device}
            onClick={() => transfer?.(d.Device)}
          >
            <span>
              {d.Name}
              {d.Device === deviceID() ? ' · Это устройство' : ''}
            </span>
            <span className="shrink-0 text-theme-secondary">
              {current === d.Device ? (d.Playing ? 'Играет' : 'На паузе') : 'Ожидает'}
            </span>
          </button>
        ))}
        {list.length < 2 && !offline && (
          <p>Откройте SharedSpace на другом устройстве под этим же аккаунтом.</p>
        )}
      </div>
    </Modal>
  );
}
