import type { AuthUser } from '../api/auth';

export const themes = [
  { id: 'classic', name: 'Классическая SharedSpace' },
  { id: 'premium', name: 'Premium' },
  { id: 'winter', name: 'Новогодняя' },
] as const;

export function themeAccess(user: AuthUser, id: string) {
  if (id === 'classic') return true;
  if (!user.theme_access) return id === 'premium' ? !!user.premium : undefined;
  if (!Object.hasOwn(user.theme_access, id)) return undefined;
  return user.theme_access[id] && (id !== 'premium' || !!user.premium);
}

export function activeTheme(user?: AuthUser | null) {
  if (!user) return 'classic';
  const id = user.theme ?? (user.premium ? 'premium' : 'classic');
  return themes.find((theme) => theme.id === id && themeAccess(user, id))?.id ?? 'classic';
}
