import { create } from 'zustand';
import { useSessionPlayer } from './sessionPlayer';

export interface Device {
  Device: string;
  Name: string;
  File: string;
  Audio: boolean;
  Playing: boolean;
  Volume: number;
  Position: number;
  ID: string;
  Command: string;
  Order: string[] | null;
  Shuffle: boolean;
  Repeat: string;
  FavoriteCursor: string;
  Duration: number;
  Updated: number;
  Rate: number;
  Muted: boolean;
  Active: boolean;
  Automatic: boolean;
}
export type Send = (command: string, data?: object) => void;
export const useRemote = create<{
  source?: Device;
  send?: Send;
  received: number;
  offline?: Device;
}>(() => ({ received: 0 }));
export function remoteCommand(command: string, data?: object) {
  const { send, source } = useRemote.getState();
  if (!source || !send || useSessionPlayer.getState().joinedRoom) return false;
  send(command, data);
  return true;
}
export function positionAt(d: Device, elapsed: number) {
  const position = d.Position + (d.Playing ? (Math.max(0, elapsed) / 1000) * (d.Rate || 1) : 0);
  return d.Duration > 0 ? Math.min(position, d.Duration) : position;
}
export function activeDevice(list: Device[], local: string) {
  return list
    .filter((d) => d.Device !== local && d.File && (d.Active || d.Playing))
    .sort((a, b) => Number(b.Playing) - Number(a.Playing) || b.Updated - a.Updated)[0];
}
export function releaseRemote() {
  useRemote.setState({ source: undefined, send: undefined, offline: undefined });
}
