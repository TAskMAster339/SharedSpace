import React from 'react';
import { Link } from 'react-router-dom';
import { GitFork } from 'lucide-react';
import { PRIVACY_POLICY_PATH } from '../constants/privacy';
import { cn } from '../utils/cn';
import { BrandLink } from './BrandLink';

interface FooterProps {
  authenticated: boolean;
  hasMobilePlayer: boolean;
}

export function Footer({ authenticated, hasMobilePlayer }: FooterProps) {
  return (
    <footer
      className={cn(
        'shrink-0 border-t border-theme bg-theme-secondary',
        !authenticated && 'guest-frame',
      )}
    >
      <div
        className={cn(
          'mx-auto flex flex-col items-center justify-between gap-3 pt-4 text-xs md:py-6 md:text-sm lg:flex-row',
          authenticated && 'max-w-6xl px-4 sm:px-6',
          hasMobilePlayer ? (authenticated ? 'pb-40' : 'pb-24') : authenticated ? 'pb-20' : 'pb-4',
        )}
      >
        <BrandLink to={authenticated ? '/dashboard' : '/'} size="footer" />
        <p className="text-theme-secondary text-center">
          © {new Date().getFullYear()} SharedSpace. Учебный проект.
        </p>
        <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-1 font-medium text-theme-secondary">
          <Link to="/feedback" className="py-1 hover:text-theme-primary">
            Обратная связь
          </Link>
          <Link
            to={PRIVACY_POLICY_PATH}
            className="py-1 hover:text-theme-primary transition-colors"
          >
            Политика конфиденциальности
          </Link>
          <a
            href="https://github.com/TAskMAster339/SharedSpace"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 py-1 hover:text-theme-primary transition-colors"
          >
            <GitFork size={16} />
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
