import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Device, remoteCommand } from '../../store/remotePlayback';

export function RemoteVolume({ device }: { device: Device }) {
  const reported = device.Muted ? 0 : Math.round(device.Volume * 100);
  const [pending, setPending] = useState<number>();
  const percent = pending ?? reported;

  useEffect(() => {
    if (pending === undefined) return;
    if (reported === pending) {
      setPending(undefined);
      return;
    }
    const timer = window.setTimeout(() => setPending(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [pending, reported]);

  function adjust(step: number) {
    const next = Math.min(100, Math.max(0, percent + step));
    if (remoteCommand('volume', { Volume: next / 100 })) setPending(next);
  }

  return (
    <div className="remote-volume" role="group" aria-label="Громкость устройства">
      <span className="truncate" title={device.Name}>
        {device.Name}
      </span>
      <button
        type="button"
        aria-label="Уменьшить громкость на 5%"
        disabled={!percent}
        onClick={() => adjust(-5)}
      >
        <Minus size={19} />
      </button>
      <output className="w-12 text-center tabular-nums">{percent}%</output>
      <button
        type="button"
        aria-label="Увеличить громкость на 5%"
        disabled={percent >= 100}
        onClick={() => adjust(5)}
      >
        <Plus size={19} />
      </button>
    </div>
  );
}
