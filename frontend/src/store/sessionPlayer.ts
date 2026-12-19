import { create } from 'zustand';

export interface SessionPlayer {
  file: string;
  audio: boolean;
  playing: boolean;
  count: number;
  control: boolean;
  busy: boolean;
  blocked: boolean;
  queue: { id: string; filename: string }[];
  play: (playing: boolean, position?: number, file?: string) => void;
  step: (direction: 1 | -1) => void;
  participants: () => void;
  returnToFile?: () => void;
  unlock: () => void;
}
export const useSessionPlayer = create<{ current?: SessionPlayer; joinedRoom?: string }>(
  () => ({}),
);
export function audioSession() {
  const session = useSessionPlayer.getState().current;
  return session?.audio ? session : undefined;
}
export function useFileSession(id?: string) {
  return useSessionPlayer((s) => (id && s.current?.file === id ? s.current : undefined));
}
