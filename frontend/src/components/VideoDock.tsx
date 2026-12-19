import { useSessionPlayer } from '../store/sessionPlayer';
import { getDirectoryContents } from '../api/directories';
import React, { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { create } from 'zustand';
import { useNavigate } from 'react-router-dom';
import { stopTrack, useAudioPlayback } from '../store/audioPlaybackStore';
import { ApiError } from '../api/client';
import { getFileContentUrl, getFileMetadata } from '../api/files';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../hooks/useToast';
import { VideoPlayer } from './VideoPlayer';

export interface Clip {
  audio?: boolean;
  id: string;
  filename: string;
  url?: string;
}
interface Session {
  id: string;
  src: string;
  clips: Clip[];
  start?: boolean;
  onSelect?: (id: string) => void;
  onBack: () => void;
}
interface Dock {
  session?: Session;
  slot?: HTMLElement;
  mini: boolean;
  path: string;
}
const useDock = create<Dock>(() => ({ mini: false, path: '' }));
const close = () =>
  useDock.setState({ session: undefined, slot: undefined, mini: false, path: '' });

export function PlayerSlot(props: Session) {
  const ref = useRef<HTMLDivElement>(null);
  const { id, src, clips, start, onSelect, onBack } = props;
  useLayoutEffect(() => {
    const slot = ref.current!;
    const old = useDock.getState();
    const path = window.location.pathname + window.location.search;
    useDock.setState({
      session: {
        id,
        src:
          (old.mini || old.slot === slot) && old.path === path && old.session?.id === id
            ? old.session.src
            : src,
        clips,
        start,
        onSelect,
        onBack,
      },
      slot,
      mini: false,
      path,
    });
  }, [id, src, clips, start, onSelect, onBack]);
  useLayoutEffect(() => {
    const slot = ref.current;
    return () => {
      if (useDock.getState().slot === slot) close();
    };
  }, []);
  return <div ref={ref} />;
}

export function VideoDock() {
  const { session, slot, mini, path } = useDock();
  const navigate = useNavigate();
  const [host] = useState(() => document.createElement('div'));
  const dock = useRef<HTMLDivElement>(null);
  const token = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user?.id);
  const offset = useToastStore((s) => s.toastDesktopTopOffsetPx);
  const request = useRef<AbortController>();
  const [automatic, setAutomatic] = useState(
    () => localStorage.getItem('video-autoplay') !== 'off',
  );
  useEffect(() => {
    function exclusivePlayback(event: Event) {
      const media = event.target;
      const video = host.querySelector('video');
      if (!video) return;
      if (media === video) {
        if (useAudioPlayback.getState().track) stopTrack();
        document.querySelectorAll('audio').forEach((audio) => {
          if (!audio.paused) audio.pause();
        });
      } else if (media instanceof HTMLAudioElement) {
        if (!video.paused) video.pause();
        if (useDock.getState().mini) close();
      }
    }
    document.addEventListener('play', exclusivePlayback, true);
    return () => document.removeEventListener('play', exclusivePlayback, true);
  }, [host]);
  const previousUser = useRef(user);
  useEffect(() => {
    if (previousUser.current !== user) {
      request.current?.abort();
      close();
      previousUser.current = user;
    }
  }, [user]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!mini) return;
    const media = window.matchMedia('(min-width: 1024px)');
    const resize = () => {
      if (!media.matches) close();
    };
    resize();
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, [mini]);
  const group = useSessionPlayer((s) => s.current);
  const sharedFile = group && !group.audio ? group.file : undefined;
  useEffect(() => {
    if (!mini || !sharedFile || !token || !session || sharedFile === session.id) return;
    const controller = new AbortController();
    void getFileContentUrl(token, sharedFile, controller.signal)
      .then(({ url }) => {
        if (!controller.signal.aborted)
          useDock.setState({
            session: { ...session, id: sharedFile, src: url, start: false },
            path: '/files/' + sharedFile,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) close();
      });
    return () => controller.abort();
  }, [sharedFile, mini, token, session]);
  const miniFile = path.startsWith('/files/') ? session?.id : undefined;
  useEffect(() => {
    if (!miniFile || !token) return;
    const controller = new AbortController();
    const check = () => {
      void getFileMetadata(token, miniFile, controller.signal)
        .then(async (file) => {
          const current = useDock.getState();
          if (
            !current.mini ||
            current.session?.id !== miniFile ||
            current.path.includes('playlist=favorites') ||
            controller.signal.aborted
          )
            return;
          const clips: Clip[] = [];
          let cursor: string | undefined;
          do {
            const page = await getDirectoryContents(
              token,
              file.directory_id,
              { files_limit: 100, files_cursor: cursor },
              controller.signal,
            );
            clips.push(...page.files.filter((f) => f.mime_type.startsWith('video/')));
            cursor = page.next_files_cursor;
          } while (cursor && !controller.signal.aborted);
          if (!controller.signal.aborted && useDock.getState() === current)
            useDock.setState({ session: { ...current.session, clips } });
        })
        .catch((error) => {
          if (
            !controller.signal.aborted &&
            error instanceof ApiError &&
            [401, 403, 404].includes(error.status)
          ) {
            const video = host.querySelector('video');
            video?.pause();
            video?.removeAttribute('src');
            video?.load();
            close();
            useToastStore.getState().showToast('Доступ к видео закрыт', 'error');
          }
        });
    };
    window.addEventListener('directory-sync', check);
    window.addEventListener('focus', check);
    const interval = window.setInterval(check, 60000);
    return () => {
      controller.abort();
      window.removeEventListener('directory-sync', check);
      window.removeEventListener('focus', check);
      window.clearInterval(interval);
    };
  }, [miniFile, token, host]);
  useLayoutEffect(() => {
    const parent = mini ? dock.current : slot;
    if (!parent) {
      host.remove();
      return;
    }
    if (host.parentNode === parent) return;
    const video = host.querySelector('video');
    const resume = video && !video.paused;
    if (host.isConnected && 'moveBefore' in parent)
      (
        parent as HTMLElement & { moveBefore: (node: Node, before: Node | null) => void }
      ).moveBefore(host, null);
    else {
      parent.appendChild(host);
      if (resume) void video.play().catch(() => {});
    }
  }, [host, slot, mini]);
  if (!session || (!slot && !mini)) return null;
  const { id, src, clips, start, onSelect, onBack } = session;
  const index = clips.findIndex((c) => c.id === id);
  const step = (delta: number) => {
    const clip = index >= 0 ? clips[index + delta] : undefined;
    if (!clip || !onSelect) return undefined;
    return async () => {
      if (!mini) {
        onSelect(clip.id);
        return;
      }
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      try {
        const url =
          clip.url || (token && (await getFileContentUrl(token, clip.id, controller.signal)).url);
        if (!url) throw new Error();
        if (controller.signal.aborted || useDock.getState().session !== session) return;
        const location = new URL(path, window.location.origin);
        if (location.pathname.startsWith('/files/')) location.pathname = '/files/' + clip.id;
        else location.searchParams.set('file', clip.id);
        useDock.setState({
          session: { ...session, id: clip.id, src: url, start: true },
          path: location.pathname + location.search,
        });
      } catch {
        if (!controller.signal.aborted && useDock.getState().session === session)
          useToastStore.getState().showToast('Видео недоступно', 'error');
      }
    };
  };
  const next = step(1);
  return (
    <>
      {mini && (
        <div
          ref={dock}
          aria-label="Мини-плеер"
          role="region"
          className="fixed right-4 z-40 w-[392px] overflow-hidden rounded-xl border border-theme bg-black shadow-xl"
          style={{ bottom: Math.max(16, offset) }}
        />
      )}
      {createPortal(
        <VideoPlayer
          key={id}
          fileId={miniFile}
          src={src}
          start={start}
          previous={step(-1)}
          next={next}
          automatic={automatic}
          onAutomatic={
            clips.length > 1
              ? (value) => {
                  setAutomatic(value);
                  localStorage.setItem('video-autoplay', value ? 'on' : 'off');
                }
              : undefined
          }
          onEnded={automatic ? next : undefined}
          onMinimize={() => {
            if (useAudioPlayback.getState().track) stopTrack();
            flushSync(() => useDock.setState({ mini: true, slot: undefined }));
            onBack();
          }}
          onRestore={mini ? () => navigate(path) : undefined}
          onClose={mini ? close : undefined}
        />,
        host,
      )}
    </>
  );
}
