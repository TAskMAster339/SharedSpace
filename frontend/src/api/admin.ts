import type { Plans } from './subscriptions';
import { apiRequest } from './client';

export type AccountRole = 'common' | 'premium' | 'admin';

export interface AccountSettings {
  username: string;
  first_name: string | null;
  second_name: string | null;
  email: string;
  role: AccountRole;
  activated: boolean;
  storage_quota: string;
  share_links_quota: number;
  shared_dirs_quota: number;
}

export interface Account extends AccountSettings {
  effective_role?: AccountRole;
  effective_quota?: string;
  id: string;
  created_at: string;
  updated_at: string;
  storage_used: string;
  share_links_count: number;
  shared_dirs_count: number;
}

export interface Overview {
  active: number;
  files: number;
  unread: number;
  activity: { day: string; registrations: number; uploads: number }[];
  users: number;
  storage_used: string;
  average_storage_used: string;
  share_links: number;
  average_share_links: number;
  shared_directories: number;
  average_shared_directories: number;
  roles: Record<AccountRole, number>;
  role_percentages: Record<AccountRole, number>;
  storage_leaders: Pick<Account, 'id' | 'username' | 'storage_used'>[];
}

export interface Page<T> {
  items: T[];
  has_more: boolean;
}

export interface DirectoryEntry {
  directory_id?: string;
  location?: string;
  id: string;
  name: string;
  kind: 'directory' | 'file';
  owner_id: string;
  owner_username: string;
  updated_at: string;
  size: string;
  mime_type?: string;
}

export interface Contents extends Page<DirectoryEntry> {
  path: Pick<DirectoryEntry, 'id' | 'name'>[];
}

export type AuditAction = 'account_update' | 'file_delete' | 'subscription' | 'price';

type AuditDetails =
  | { monthly_price: number; old_price: number; plan?: Plans; previous_plan?: Plans }
  | { kind: 'grant' | 'extend' | 'revoke'; expires_at: string }
  | { before: AccountSettings; after: AccountSettings }
  | { name: string; reason: string; path: Contents['path']; file_owner_id: string };

export interface AuditEvent {
  id: string;
  actor_id: string;
  actor_username: string;
  action: AuditAction;
  target_id: string;
  details: AuditDetails;
  created_at: string;
}

export function adminGet<T>(path: string, token: string, signal: AbortSignal) {
  return apiRequest<T>('/admin' + path, { token, signal });
}

export function saveAccount(
  token: string,
  id: string,
  before: AccountSettings,
  after: AccountSettings,
) {
  return apiRequest<Account>('/admin/users/' + id, {
    token,
    method: 'PATCH',
    body: JSON.stringify({ before, after, confirmed: true }),
  });
}

export function deleteAdminFile(
  token: string,
  userId: string,
  directoryId: string,
  file: DirectoryEntry,
  reason: string,
) {
  return apiRequest<void>('/admin/users/' + userId + '/files/' + file.id, {
    token,
    method: 'DELETE',
    body: JSON.stringify({
      directory_id: directoryId,
      updated_at: file.updated_at,
      reason,
      confirmed: true,
    }),
  });
}
