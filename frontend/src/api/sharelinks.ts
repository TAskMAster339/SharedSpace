import { apiRequest } from './client';
import type { DocumentEditorSession, OfficeLayout, OfficeTheme } from './documents';

export type ShareLinkAccess = 'public' | 'authenticated';

export interface ShareLink {
  id: string;
  file_id: string | null;
  directory_id: string | null;
  token: string;
  access_type: ShareLinkAccess;
  expires_at: string | null;
  created_at: string;
  has_password: boolean;
  is_active: boolean;
}

export interface ShareLinkResolveResult {
  directory_purpose?: 'general' | 'audio' | 'image' | 'video';
  file_id: string;
  cover_url?: string;
  filename: string;
  extension: string;
  mime_type: string;
  size: number;
  owner_username: string;
  created_at: string;
  url: string;
}

export interface CreateShareLinkRequest {
  access_type: ShareLinkAccess;
  expires_at?: string | null;
  password?: string;
}

export interface UpdateShareLinkRequest {
  access_type?: ShareLinkAccess;
  expires_at?: string | null;
  password?: string | null;
}

export function createShareLink(
  accessToken: string,
  fileId: string,
  body: CreateShareLinkRequest,
): Promise<ShareLink> {
  return apiRequest<ShareLink>(`/files/${fileId}/share-links`, {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify(body),
  });
}

export function listShareLinks(accessToken: string, fileId: string): Promise<ShareLink[]> {
  return apiRequest<ShareLink[]>(`/files/${fileId}/share-links`, {
    method: 'GET',
    token: accessToken,
  });
}

export function updateShareLink(
  accessToken: string,
  linkId: string,
  body: UpdateShareLinkRequest,
): Promise<ShareLink> {
  return apiRequest<ShareLink>(`/share-links/${linkId}`, {
    method: 'PATCH',
    token: accessToken,
    body: JSON.stringify(body),
  });
}

export function deleteShareLink(accessToken: string, linkId: string): Promise<void> {
  return apiRequest<void>(`/share-links/${linkId}`, {
    method: 'DELETE',
    token: accessToken,
  });
}

export function resolveShareLink(
  token: string,
  accessToken?: string | null,
  password?: string,
  signal?: AbortSignal,
): Promise<ShareLinkResolveResult> {
  return apiRequest<ShareLinkResolveResult>(`/s/${token}`, {
    method: 'GET',
    cache: 'no-store',
    signal,
    ...(accessToken ? { token: accessToken } : {}),
    ...(password ? { headers: { 'X-SharedLink-Password': encodeURIComponent(password) } } : {}),
  });
}

export function startSharedOfficePreview(
  token: string,
  accessToken: string | null,
  password: string,
  theme: OfficeTheme,
  signal: AbortSignal,
  layout?: OfficeLayout,
): Promise<DocumentEditorSession> {
  return apiRequest<DocumentEditorSession>(
    `/s/${token}/preview-session?theme=${theme}${layout ? `&layout=${layout}` : ''}`,
    {
      method: 'POST',
      signal,
      ...(accessToken ? { token: accessToken } : {}),
      ...(password ? { headers: { 'X-SharedLink-Password': encodeURIComponent(password) } } : {}),
    },
  );
}

// ---- Directory share links ----

export interface DirectoryShareLinkFile {
  updated_at?: string;
  cover_url?: string;
  id: string;
  filename: string;
  extension: string;
  mime_type: string;
  size: number;
  url: string;
  created_at: string;
}

export interface DirectoryShareLinkSubdir {
  created_at?: string;
  updated_at?: string;
  cover_url?: string;
  id: string;
  name: string;
  size_bytes?: number;
}

export interface DirectoryShareLinkResolveResult {
  cover_url?: string;
  purpose?: 'general' | 'audio' | 'image' | 'video';
  id: string;
  name: string;
  token: string;
  subdirectories: DirectoryShareLinkSubdir[];
  files: DirectoryShareLinkFile[];
  owner_username: string;
  next_dirs_cursor?: string;
  next_files_cursor?: string;
}

export interface ResolveDirectoryShareLinkParams {
  sortBy?: 'name' | 'created_at' | 'updated_at' | 'size';
  order?: 'asc' | 'desc';
  subDirId?: string;
  dirsLimit?: number;
  dirsCursor?: string;
  filesLimit?: number;
  filesCursor?: string;
}

export function createDirectoryShareLink(
  accessToken: string,
  dirId: string,
  body: CreateShareLinkRequest,
): Promise<ShareLink> {
  return apiRequest<ShareLink>(`/directories/${dirId}/share-links`, {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify(body),
  });
}

export function listDirectoryShareLinks(accessToken: string, dirId: string): Promise<ShareLink[]> {
  return apiRequest<ShareLink[]>(`/directories/${dirId}/share-links`, {
    method: 'GET',
    token: accessToken,
  });
}

export function resolveDirectoryShareLink(
  token: string,
  params?: ResolveDirectoryShareLinkParams,
  accessToken?: string | null,
  password?: string,
  signal?: AbortSignal,
): Promise<DirectoryShareLinkResolveResult> {
  const search = new URLSearchParams();
  if (params?.sortBy) search.set('sort_by', params.sortBy);
  if (params?.order) search.set('order', params.order);
  if (params?.subDirId) search.set('dir', params.subDirId);
  if (params?.dirsLimit) search.set('dirs_limit', String(params.dirsLimit));
  if (params?.dirsCursor) search.set('dirs_cursor', params.dirsCursor);
  if (params?.filesLimit) search.set('files_limit', String(params.filesLimit));
  if (params?.filesCursor) search.set('files_cursor', params.filesCursor);
  const qs = search.toString();
  let path = `/sd/${token}`;
  if (qs) path += `?${qs}`;
  return apiRequest<DirectoryShareLinkResolveResult>(path, {
    method: 'GET',
    ...(accessToken ? { token: accessToken } : {}),
    ...(password ? { headers: { 'X-SharedLink-Password': encodeURIComponent(password) } } : {}),
    signal,
  });
}
