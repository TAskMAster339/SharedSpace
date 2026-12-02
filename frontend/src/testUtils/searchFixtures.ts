import { SearchItem, SearchResponse } from '../api/search';
export const searchItem = (id: string, name = id): SearchItem => ({
  id,
  name,
  size: 12,
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-02T00:00:00Z',
});
export const searchResponse = (overrides: Partial<SearchResponse> = {}): SearchResponse => ({
  query: 'report',
  type: 'all',
  files: { items: [] },
  directories: { items: [] },
  users: { items: [] },
  ...overrides,
});
