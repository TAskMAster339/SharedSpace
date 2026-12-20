import { apiRequest } from './client';
import { getFileMetadata } from './files';

export interface Discovery {
  id: string;
  name: string;
  directory: string;
  folder: string;
  size: number;
  mime: string;
}
export interface Entry extends Discovery {
  position: number;
  created: string;
  owner: string;
  room: string;
  count: number;
}
export type Widget =
  | 'music'
  | 'videos'
  | 'sessions'
  | 'recent'
  | 'activity'
  | 'storage'
  | 'roulette'
  | 'memories'
  | 'pins';
export type WidgetLayout = { left: Widget[]; right: Widget[]; hidden: Widget[] };
export type PinnedFolder = { id: string; name: string; shared: boolean };
export type MemoryFile = Pick<Entry, 'id' | 'name' | 'mime' | 'created'>;
export interface Overview {
  layout?: WidgetLayout | null;
  pins?: PinnedFolder[];
  memories?: MemoryFile[];
  hasFiles: boolean;
  hasFolder: boolean;
  hasLink: boolean;
  videos: Entry[];
  sessions: Entry[];
  activity: Entry[];
}
export const overview = (token: string, signal: AbortSignal) =>
  apiRequest<Overview>(
    '/dashboard?timezone=' +
      encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
    { token, signal },
  );
export const discover = (token: string, type: string, last: string, signal: AbortSignal) =>
  apiRequest<Discovery | null>(
    '/files/random?' + new URLSearchParams({ type, last, scope: 'accessible' }),
    {
      token,
      signal,
    },
  );

function historyIds(user: string): string[] {
  try {
    const ids = JSON.parse(
      localStorage.getItem('opened-files:' + user) ??
        localStorage.getItem('recent-documents:' + user) ??
        '[]',
    );
    return Array.isArray(ids)
      ? ids.filter((id) => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}
export function rememberOpenedFile(user: string, id: string) {
  try {
    localStorage.setItem(
      'opened-files:' + user,
      JSON.stringify([id, ...historyIds(user).filter((old) => old !== id)].slice(0, 6)),
    );
    window.dispatchEvent(new Event('file-opened'));
  } catch {
    return;
  }
}
export async function recentlyOpened(token: string, user: string, signal: AbortSignal) {
  const files = await Promise.all(
    historyIds(user).map((id) => getFileMetadata(token, id, signal).catch(() => null)),
  );
  return files.filter((d) => d !== null);
}
