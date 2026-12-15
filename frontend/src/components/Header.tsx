import React, { useState, useRef, useEffect, useId } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Settings,
  ShieldCheck,
  LogOut,
  ChevronDown,
  MoonStar,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { adminGet } from '../api/admin';
import { useAuthStore } from '../store/authStore';
import { useAuth } from '../hooks/useAuth';
import { useTheme } from '../hooks/useTheme';
import { UserSearch } from './UserSearch';
import { Avatar } from './ui/Avatar';
import { cn } from '../utils/cn';

const logo = '/logo-mark.png';

interface WorkspaceHeader {
  nearLogo: React.ReactNode;
  themeButton: React.ReactNode;
  actions?: React.ReactNode;
  leave: (action: () => void) => void;
}

interface HeaderProps {
  workspace?: WorkspaceHeader;
  sidebar?: {
    id: string;
    collapsed: boolean;
    onToggle: () => void;
  };
}

function HeaderThemeButton() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="shrink-0 rounded-theme p-2 transition-colors hover:bg-theme-hover"
      aria-label="Переключить тему"
    >
      <MoonStar size={20} className={theme === 'dark' ? 'text-brand' : 'text-theme-secondary'} />
    </button>
  );
}

export const Header: React.FC<HeaderProps> = ({ workspace, sidebar }) => {
  const { isAuthenticated, user, firstName, lastName, logout } = useAuth();
  const accessToken = useAuthStore((state) => state.accessToken);
  const [adminToken, setAdminToken] = useState<string>();
  const navigate = useNavigate();
  const location = useLocation();
  const isOnLandingPage = location.pathname === '/';
  const sidebarLabel = sidebar?.collapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню';
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchId = useId();
  const lastNameInitial = lastName ? lastName.charAt(0).toUpperCase() + '.' : '';

  const profileRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchBtnRef = useRef<HTMLButtonElement>(null);

  // Закрытие выпадающих элементов по клику в любом месте вне их самих и их триггеров
  useEffect(() => {
    if (!dropdownOpen && !mobileSearchOpen) return;

    const handlePointerDown = (e: Event) => {
      const target = e.target as Node;

      if (dropdownOpen && !profileRef.current?.contains(target)) {
        setDropdownOpen(false);
      }
      if (
        mobileSearchOpen &&
        !mobileSearchRef.current?.contains(target) &&
        !mobileSearchBtnRef.current?.contains(target)
      ) {
        setMobileSearchOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handlePointerDown, true);
    };
  }, [dropdownOpen, mobileSearchOpen]);

  useEffect(() => {
    if (!dropdownOpen || !accessToken) return;
    const controller = new AbortController();
    adminGet<null>('/session', accessToken, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setAdminToken(accessToken);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAdminToken(undefined);
      });
    return () => controller.abort();
  }, [accessToken, dropdownOpen]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const shortcut = (event: KeyboardEvent) => {
      if (
        (!event.ctrlKey && !event.metaKey) ||
        event.altKey ||
        (event.code !== 'KeyF' && !['f', 'а'].includes(event.key.toLowerCase()))
      )
        return;
      if ((event.target as HTMLElement)?.closest?.('[role="dialog"], [contenteditable="true"]'))
        return;
      event.preventDefault();
      if (window.innerWidth < 768) setMobileSearchOpen(true);
      else window.dispatchEvent(new CustomEvent('sharedspace:focus-search', { detail: 'desktop' }));
    };
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [isAuthenticated]);
  useEffect(() => {
    if (!mobileSearchOpen) return;
    const frame = requestAnimationFrame(() =>
      window.dispatchEvent(new CustomEvent('sharedspace:focus-search', { detail: 'mobile' })),
    );
    return () => cancelAnimationFrame(frame);
  }, [mobileSearchOpen]);

  useEffect(() => {
    setMobileSearchOpen(false);
  }, [location.pathname, location.search]);

  const toggleMobileSearch = () => {
    setMobileSearchOpen((open) => !open);
  };

  function navigateFromHeader(event: React.MouseEvent<HTMLAnchorElement>, to: string) {
    if (
      !workspace ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    workspace.leave(() => navigate(to));
  }

  const handleLogout = () => {
    setDropdownOpen(false);
    const action = () => {
      logout();
      navigate('/');
    };
    if (workspace) workspace.leave(action);
    else action();
  };

  const scrollToSection = (id: string) => (e: React.MouseEvent) => {
    const el = document.getElementById(id);
    if (el) {
      e.preventDefault();
      el.scrollIntoView({
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'start',
      });
    }
  };

  return (
    <header
      className={cn(
        'sticky top-0 z-50 flex h-[var(--app-header-height)] w-full shrink-0 items-center justify-between border-b border-theme bg-theme-secondary sm:px-6',
        workspace ? 'gap-2 px-2' : 'px-4',
        isOnLandingPage && 'landing-header',
      )}
    >
      <div
        className={cn(
          'flex min-w-0 items-center gap-2',
          workspace || sidebar ? 'lg:gap-4' : 'sm:gap-8',
        )}
      >
        {isOnLandingPage ? (
          <div className="flex items-center gap-2 shrink-0">
            <img
              draggable={false}
              src={logo}
              alt="SharedSpace"
              className="w-8 h-8 rounded-theme shadow-theme-card"
            />
            <span className="text-xl font-semibold tracking-tight hidden sm:inline">
              <span className="text-brand-dark dark:text-brand">Shared</span>
              <span className="text-brand">Space</span>
            </span>
          </div>
        ) : (
          <Link
            draggable={false}
            to={isAuthenticated ? '/dashboard' : '/'}
            onClick={(event) => navigateFromHeader(event, isAuthenticated ? '/dashboard' : '/')}
            aria-label="SharedSpace"
            className="flex shrink-0 cursor-pointer items-center gap-2"
          >
            <img
              draggable={false}
              src={logo}
              alt=""
              className="size-8 rounded-theme shadow-theme-card"
            />
            <span
              className={cn(
                'hidden font-semibold tracking-tight',
                workspace ? 'min-[390px]:inline sm:text-xl' : 'text-xl sm:inline',
              )}
            >
              <span className="text-brand-dark dark:text-brand">Shared</span>
              <span className="text-brand">Space</span>
            </span>
          </Link>
        )}

        {sidebar && (
          <button
            type="button"
            aria-label={sidebarLabel}
            title={sidebarLabel}
            aria-controls={sidebar.id}
            aria-expanded={!sidebar.collapsed}
            onClick={sidebar.onToggle}
            className="hidden size-9 shrink-0 place-items-center rounded-theme border border-theme text-theme-secondary transition-colors hover:bg-theme-hover hover:text-brand md:grid"
          >
            {sidebar.collapsed ? (
              <PanelLeftOpen size={18} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} aria-hidden="true" />
            )}
          </button>
        )}
        {workspace?.nearLogo}

        {!isAuthenticated && (
          <nav className="hidden md:flex items-center gap-6">
            <Link
              draggable={false}
              to="/#features"
              onClick={scrollToSection('features')}
              className="text-sm font-medium text-theme-secondary hover:text-theme-primary transition-colors"
            >
              Возможности
            </Link>
            <Link
              draggable={false}
              to="/#how-it-works"
              onClick={scrollToSection('how-it-works')}
              className="text-sm font-medium text-theme-secondary hover:text-theme-primary transition-colors"
            >
              Как начать
            </Link>
            <Link
              to="/#faq"
              onClick={scrollToSection('faq')}
              className="text-sm font-medium text-theme-secondary hover:text-theme-primary"
            >
              Вопросы
            </Link>
          </nav>
        )}
      </div>

      {isAuthenticated ? (
        <>
          <UserSearch className="mx-4 hidden min-w-0 max-w-2xl flex-1 md:block lg:mx-8" />

          <div
            className={cn(
              'flex shrink-0 items-center gap-1',
              workspace ? 'sm:gap-2 lg:gap-4' : 'sm:gap-4',
            )}
          >
            <button
              type="button"
              ref={mobileSearchBtnRef}
              aria-expanded={mobileSearchOpen}
              aria-controls={mobileSearchOpen ? mobileSearchId : undefined}
              onClick={toggleMobileSearch}
              className="group p-2 rounded-theme hover:bg-theme-hover transition-colors md:hidden"
              aria-label="Поиск"
            >
              {mobileSearchOpen ? (
                <X size={20} className="text-theme-secondary" />
              ) : (
                <Search
                  size={20}
                  className="text-theme-secondary group-hover:text-brand transition-colors"
                />
              )}
            </button>

            {workspace?.themeButton ?? <HeaderThemeButton />}
            {workspace?.actions}

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                aria-label="Меню аккаунта"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center gap-2 rounded-theme p-1 transition-colors hover:bg-theme-hover"
              >
                <Avatar username={user?.username ?? ''} className="w-8 h-8 border border-theme" />
                <span
                  className={cn(
                    'hidden text-sm font-medium text-theme-primary',
                    workspace ? 'lg:block' : 'sm:block',
                  )}
                >
                  {firstName || user?.username} {lastNameInitial}
                </span>
                <ChevronDown
                  size={16}
                  className={cn(
                    'text-theme-muted transition-transform duration-200',
                    workspace && 'hidden sm:block',
                    dropdownOpen && 'rotate-180',
                  )}
                />
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 top-12 w-48 bg-theme-secondary rounded-theme shadow-theme-dropdown border border-theme z-20 overflow-hidden">
                  <Link
                    draggable={false}
                    to="/settings"
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-theme-secondary hover:bg-theme-hover transition-colors"
                    onClick={(event) => {
                      setDropdownOpen(false);
                      navigateFromHeader(event, '/settings');
                    }}
                  >
                    <Settings size={16} className="text-theme-muted" /> Настройки
                  </Link>
                  {accessToken && adminToken === accessToken && (
                    <Link
                      draggable={false}
                      to="/admin"
                      className="flex items-center gap-3 px-4 py-2.5 text-sm text-theme-secondary hover:bg-theme-hover transition-colors"
                      onClick={(event) => {
                        setDropdownOpen(false);
                        navigateFromHeader(event, '/admin');
                      }}
                    >
                      <ShieldCheck
                        size={16}
                        className="shrink-0 text-theme-muted"
                        aria-hidden="true"
                      />
                      Админка
                    </Link>
                  )}

                  <button
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-danger w-full text-left hover:bg-danger-light transition-colors"
                    onClick={handleLogout}
                  >
                    <LogOut size={16} /> Выход
                  </button>
                </div>
              )}
            </div>
          </div>

          {mobileSearchOpen && (
            <div
              id={mobileSearchId}
              ref={mobileSearchRef}
              onBlur={(event) => {
                if (
                  event.relatedTarget &&
                  !event.currentTarget.contains(event.relatedTarget as Node)
                )
                  setMobileSearchOpen(false);
              }}
              className="absolute left-0 right-0 top-20 mx-3 z-40 md:hidden"
            >
              <UserSearch
                mode="mobile"
                onDismiss={() => {
                  setMobileSearchOpen(false);
                  mobileSearchBtnRef.current?.focus();
                }}
                className="w-full ring-2 ring-brand/50 rounded-theme"
              />
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          <HeaderThemeButton />
          <Link
            draggable={false}
            to="/login"
            className="text-sm font-medium text-theme-secondary hover:text-theme-primary px-3 sm:px-4 py-2 rounded-theme transition-colors whitespace-nowrap"
          >
            Войти
          </Link>
          <Link
            draggable={false}
            to="/register"
            className="text-sm font-medium text-theme-on-brand bg-brand hover:bg-brand-hover px-3 sm:px-4 py-2 rounded-theme transition-colors whitespace-nowrap"
          >
            {isOnLandingPage ? 'Регистрация' : 'Зарегистрироваться'}
          </Link>
        </div>
      )}
    </header>
  );
};
