import React from 'react';
import { Star } from 'lucide-react';
import { cn } from '../../utils/cn';

export function FavoriteActionIcon({
  isFavorite,
  size = 18,
}: {
  isFavorite: boolean;
  size?: number;
}) {
  return (
    <Star
      aria-hidden="true"
      size={size}
      fill={isFavorite ? 'currentColor' : 'none'}
      className={cn(
        'transition-colors',
        isFavorite
          ? 'text-yellow-400'
          : 'text-theme-muted group-hover:text-yellow-400 group-focus-visible:text-yellow-400',
      )}
    />
  );
}
