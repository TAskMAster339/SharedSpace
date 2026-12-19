import React from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { create } from 'zustand';
export const useDeviceDialog = create<{ open: boolean }>(() => ({ open: false }));
export function DeviceButton({ menu }: { menu?: () => void }) {
  return (
    <button
      type="button"
      className={
        menu
          ? 'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-theme-secondary hover:bg-theme-hover'
          : 'inline-flex size-10 shrink-0 items-center justify-center rounded-theme hover:bg-brand/10 hover:text-brand [@media(pointer:coarse)]:size-11'
      }
      aria-label="Устройства воспроизведения"
      title="Устройства воспроизведения"
      onClick={() => {
        menu?.();
        useDeviceDialog.setState({ open: true });
        window.dispatchEvent(new Event('media-sync'));
      }}
    >
      <MonitorSmartphone size={menu ? 16 : 19} className="shrink-0" />
      {menu && 'Устройства'}
    </button>
  );
}
