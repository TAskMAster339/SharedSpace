import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useFavorites } from '../../hooks/useFavorites';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { cn } from '../../utils/cn';
import { playbackControl } from './PlaybackOptions';

export function TrackFavoriteButton({ fileId }: { fileId: string }) {
  const token = useAuthStore((state) => state.accessToken);
  const { isFavorite, toggleFavorite, loadFavorites, loadedToken } = useFavorites();
  const [pending, setPending] = useState(false);
  const favorite = isFavorite(fileId);
  const label = favorite ? 'Убрать из избранного' : 'Добавить в избранное';

  useEffect(() => {
    if (token) void loadFavorites(token);
  }, [token, loadFavorites]);

  if (!token) return null;

  return (
    <button
      type="button"
      className={cn(playbackControl, favorite && 'text-yellow-400 hover:text-yellow-400')}
      aria-label={label}
      aria-pressed={favorite}
      title={label}
      disabled={pending || loadedToken !== token}
      onClick={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        setPending(true);
        try {
          await toggleFavorite(fileId);
        } catch {
          useToastStore.getState().showToast('Не удалось обновить избранное', 'error');
        } finally {
          setPending(false);
        }
      }}
    >
      <Star size={20} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  );
}
