import { useEffect, useState } from 'react';
import { media } from '../api/media';
import { ApiError } from '../api/client';
import { useAuthStore } from '../store/authStore';
type Progress = { Position: number; Revision: number };
export function useProgress(ref: React.RefObject<HTMLVideoElement | null>, File?: string) {
  const [resume, setResume] = useState(0);
  useEffect(() => {
    const el = ref.current,
      user = useAuthStore.getState().user?.id;
    setResume(0);
    if (!el || !File || !user) return;
    let active = true,
      revision = -1,
      busy = false,
      pending: number | undefined,
      last = -1,
      started = false;
    void media<Progress>('progress', { File })
      .then((p) => {
        if (!active) return;
        revision = p.Revision;
        if (p.Position > 0 && !started && !el.currentTime && el.paused) setResume(p.Position);
      })
      .catch(() => {});
    const flush = async () => {
      if (
        busy ||
        pending === undefined ||
        revision < 0 ||
        user !== useAuthStore.getState().user?.id
      )
        return;
      const position = pending;
      pending = undefined;
      busy = true;
      try {
        const value = await media<Progress>(
          'save',
          { File, Position: position, Revision: revision },
          true,
        );
        revision = value.Revision;
        last = position;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) revision = -1;
      } finally {
        busy = false;
        if (pending !== undefined) void flush();
      }
    };
    const save = () => {
      if (!started || revision < 0) return;
      const position = el.ended ? 0 : el.currentTime;
      if (position === last && !busy) return;
      pending = position;
      void flush();
    };
    const start = () => {
      started = true;
      setResume(0);
    };
    const seek = () => {
      start();
      save();
    };
    const tick = window.setInterval(() => {
      if (!el.paused) save();
    }, 15000);
    el.addEventListener('play', start);
    el.addEventListener('seeked', seek);
    el.addEventListener('pause', save);
    el.addEventListener('ended', save);
    window.addEventListener('pagehide', save);
    return () => {
      active = false;
      save();
      window.clearInterval(tick);
      el.removeEventListener('play', start);
      el.removeEventListener('seeked', seek);
      el.removeEventListener('pause', save);
      el.removeEventListener('ended', save);
      window.removeEventListener('pagehide', save);
    };
  }, [ref, File]);
  return resume;
}
