import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../utils/cn';

interface BrandLinkProps {
  to: string;
  size?: 'header' | 'footer' | 'editor';
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
}

export function BrandLink({ to, size = 'header', onClick }: BrandLinkProps) {
  return (
    <Link
      to={to}
      onClick={(event) => {
        onClick?.(event);
        if (
          to === '/' &&
          !event.defaultPrevented &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.shiftKey &&
          event.button === 0
        ) {
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }}
      draggable={false}
      aria-label="SharedSpace"
      className="flex shrink-0 items-center gap-2"
    >
      <img
        src="/logo-mark.png"
        draggable={false}
        alt=""
        className={cn('rounded-theme shadow-theme-card', size === 'footer' ? 'size-7' : 'size-8')}
      />
      <span
        className={cn(
          'font-semibold tracking-tight',
          size === 'footer'
            ? 'text-sm'
            : size === 'editor'
              ? 'hidden min-[390px]:inline sm:text-xl'
              : 'hidden sm:inline text-xl',
        )}
      >
        <span className="text-brand-dark [.dark_&]:text-theme-primary">Shared</span>
        <span className="text-brand [.dark_&]:text-brand-hover">Space</span>
      </span>
    </Link>
  );
}
