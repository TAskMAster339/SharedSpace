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
export interface Overview {
  hasFiles: boolean;
  hasFolder: boolean;
  hasLink: boolean;
  videos: Entry[];
  sessions: Entry[];
  activity: Entry[];
}
export const overview = (token: string, signal: AbortSignal) =>
  apiRequest<Overview>('/dashboard', { token, signal });
export const discover = (token: string, type: string, last: string, signal: AbortSignal) =>
  apiRequest<Discovery | null>('/files/random?' + new URLSearchParams({ type, last }), {
    token,
    signal,
  });

function historyIds(user: string): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem('recent-documents:' + user) || '[]');
    return Array.isArray(ids)
      ? ids.filter((id) => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)).slice(0, 3)
      : [];
  } catch {
    return [];
  }
}
export function rememberDocument(user: string, id: string) {
  try {
    localStorage.setItem(
      'recent-documents:' + user,
      JSON.stringify([id, ...historyIds(user).filter((old) => old !== id)].slice(0, 3)),
    );
  } catch {
    return;
  }
}
export async function recentDocuments(token: string, user: string, signal: AbortSignal) {
  const docs = await Promise.all(
    historyIds(user).map((id) => getFileMetadata(token, id, signal).catch(() => null)),
  );
  return docs.filter((d) => d !== null);
}
