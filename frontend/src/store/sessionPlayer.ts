import { create } from 'zustand';

export interface SessionPlayer {
  file: string;
  audio: boolean;
  playing: boolean;
  count: number;
  control: boolean;
  busy: boolean;
  blocked: boolean;
  queue: { id: string; filename: string; audio?: boolean }[];
  play: (playing: boolean, position?: number, file?: string) => void;
  step: (direction: 1 | -1) => void;
  participants: () => void;
  returnToFile?: () => void;
  unlock: () => void;
}
export const useSessionPlayer = create<{
  current?: SessionPlayer;
  joinedRoom?: string;
  choice?: PlaybackChoice;
  videoVolume?: number;
}>(() => ({}));
export function audioSession() {
  const session = useSessionPlayer.getState().current;
  return session?.audio ? session : undefined;
}
export function useFileSession(id?: string) {
  return useSessionPlayer((s) => (id && s.current?.file === id ? s.current : undefined));
}

export type PlaybackChoice = { file?: string; name?: string; personal?: () => void };
export function requestPlayback(choice: PlaybackChoice) {
  const { joinedRoom, current } = useSessionPlayer.getState();
  if (!joinedRoom || (choice.file && choice.file === current?.file)) return false;
  useSessionPlayer.setState({ choice });
  return true;
}
export function dismissPlaybackChoice() {
  useSessionPlayer.setState({ choice: undefined });
}
