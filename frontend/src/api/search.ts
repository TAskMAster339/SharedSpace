import { apiRequest } from './client';
import type { Permissions } from './directories';

export type SearchKind = 'files' | 'directories' | 'users';
export type SearchType = SearchKind | 'all';
export interface SearchItem {
  permissions?: Permissions;
  is_system?: boolean;
  is_shared?: boolean;
  id: string;
  name: string;
  parent_id?: string;
  parent_name?: string;
  size: number;
  mime_type?: string;
  extension?: string;
  username?: string;
  first_name?: string;
  second_name?: string;
  created_at: string;
  updated_at: string;
}
export interface SearchPageData {
  items: SearchItem[];
  next_cursor?: string;
}
export interface SearchResponse {
  query: string;
  type: SearchType;
  files: SearchPageData;
  directories: SearchPageData;
  users: SearchPageData;
}
export const searchCategories: { type: SearchType; label: string; prefix: string }[] = [
  { type: 'all', label: 'Все', prefix: '' },
  { type: 'files', label: 'Файлы', prefix: '/f' },
  { type: 'directories', label: 'Папки', prefix: '/d' },
  { type: 'users', label: 'Люди', prefix: '/u' },
];
export function parseSearch(raw: string): { text: string; type: SearchType } {
  const value = raw.trim();
  const match = /^\/([fdu])(?:\s+|$)/i.exec(value);
  return match
    ? {
        text: value.slice(match[0].length).trim(),
        type: ({ f: 'files', d: 'directories', u: 'users' } as const)[
          match[1].toLowerCase() as 'f' | 'd' | 'u'
        ],
      }
    : { text: value, type: 'all' };
}
export function searchWithType(raw: string, type: SearchType): string {
  const prefix = searchCategories.find((category) => category.type === type)?.prefix;
  return prefix ? `${prefix} ${parseSearch(raw).text}` : parseSearch(raw).text;
}
export function globalSearch(
  token: string,
  query: string,
  options: {
    limit?: number;
    type?: SearchType;
    files_cursor?: string;
    directories_cursor?: string;
    users_cursor?: string;
  } = {},
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const params = new URLSearchParams({ q: query });
  Object.entries(options).forEach(([key, value]) => {
    if (value !== undefined) params.set(key, String(value));
  });
  return apiRequest<SearchResponse>(`/search?${params}`, { token, signal });
}
