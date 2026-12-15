import { useDirectoryQuery } from '../hooks/useDirectorySearch';
import React, { useEffect, useId, useRef, useState } from 'react';
import { File, Folder, User, Layers, UserPlus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  parseSearch,
  searchCategories,
  searchWithType,
  SearchItem,
  SearchKind,
} from '../api/search';
import { useGlobalSearch } from '../hooks/useGlobalSearch';
import { InviteUserModal, InvitableUser } from './InviteUserModal';
import { SearchBar } from './ui/SearchBar';
import { Button } from './ui/Button';
import { cn } from '../utils/cn';
import { formatFileSize, formatDate } from '../utils/format';

export const UserSearch: React.FC<{
  className?: string;
  mode?: 'desktop' | 'mobile';
  onDismiss?: () => void;
}> = ({ className, mode = 'desktop', onDismiss }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const updateQuery = (value: string) => {
    setQuery(value);
    if (mode === 'desktop') useDirectoryQuery.setState({ path: location.pathname, query: value });
  };
  useEffect(() => {
    if (mode !== 'desktop') return;
    if (location.pathname !== '/search') setQuery('');
    return () => useDirectoryQuery.setState({ path: '', query: '' });
  }, [location.pathname, mode]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [invite, setInvite] = useState<InvitableUser | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const listID = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (event: Event) => {
      if ((event as CustomEvent).detail !== mode) return;
      input.current?.focus();
      setOpen(true);
    };
    window.addEventListener('sharedspace:focus-search', focus);
    return () => window.removeEventListener('sharedspace:focus-search', focus);
  }, [mode]);
  const { data, loading, error, ready, retry } = useGlobalSearch(open ? query : '', 5);
  const parsed = parseSearch(query);
  const entries = (['files', 'directories', 'users'] as SearchKind[]).flatMap((kind) =>
    (data?.[kind].items || []).map((item) => ({ kind, item })),
  );
  useEffect(() => {
    setOpen(false);
    setActive(-1);
    if (location.pathname === '/search')
      setQuery(new URLSearchParams(location.search).get('q') || '');
  }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) {
        setOpen(false);
        setActive(-1);
        input.current?.blur();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', outside, true);
    };
  }, [open]);
  const selected = active >= 0 && active < entries.length ? active : entries.length ? 0 : -1;
  const dismissForNavigation = () => {
    input.current?.blur();
    setOpen(false);
    setActive(-1);
    onDismiss?.();
  };
  const showAll = () => {
    dismissForNavigation();
    navigate(`/search?${new URLSearchParams({ q: query })}`);
  };
  const choose = (kind: SearchKind, item: SearchItem) => {
    setOpen(false);
    setActive(-1);
    if (kind === 'users')
      setInvite({
        id: item.id,
        username: item.username || item.name,
        first_name: item.first_name,
        second_name: item.second_name,
      });
    else {
      dismissForNavigation();
      navigate(`/${kind === 'files' ? 'files' : 'directories'}/${item.id}`);
    }
  };
  return (
    <>
      <div
        ref={ref}
        className={cn('relative', className)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          input.current?.blur();
          setOpen(false);
          setActive(-1);
          onDismiss?.();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
            setActive(-1);
          }
        }}
      >
        <SearchBar
          placeholder="Поиск файлов, папок и людей"
          shortcut={
            mode === 'desktop'
              ? /Mac|iPhone|iPad/.test(navigator.platform)
                ? '⌘ F'
                : 'Ctrl F'
              : undefined
          }
          value={query}
          inputRef={input}
          onSearch={() => setOpen(true)}
          onChange={(value) => {
            updateQuery(value);
            setOpen(true);
            setActive(-1);
          }}
          inputProps={{
            'aria-label': 'Поиск файлов, папок и людей',
            'aria-keyshortcuts': 'Control+f Meta+f',
            role: 'combobox',
            'aria-expanded': open,
            'aria-controls': listID,
            'aria-autocomplete': 'list',
            'aria-activedescendant':
              open && selected >= 0 && !loading ? `${listID}-${selected}` : undefined,
            maxLength: 520,
            onFocus: () => setOpen(true),
            onKeyDown: (event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setOpen(true);
                setActive((value) =>
                  entries.length
                    ? ((value < 0 ? 0 : value) +
                        (event.key === 'ArrowDown' ? 1 : entries.length - 1)) %
                      entries.length
                    : -1,
                );
              }
              if (event.key === 'Enter' && ready) {
                event.preventDefault();
                if (event.ctrlKey || event.metaKey) showAll();
                else if (!loading && selected >= 0 && entries[selected])
                  choose(entries[selected].kind, entries[selected].item);
              }
            },
          }}
        />
        {open && (
          <div className="search-panel absolute left-0 right-0 top-full mt-2 bg-theme-secondary rounded-theme border border-theme shadow-theme-dropdown z-30 overflow-hidden">
            <div className="grid grid-cols-4 gap-1.5 p-2 border-b border-theme">
              {searchCategories.map((category) => {
                const Icon =
                  category.type === 'files'
                    ? File
                    : category.type === 'directories'
                      ? Folder
                      : category.type === 'users'
                        ? User
                        : Layers;
                return (
                  <button
                    key={category.type}
                    type="button"
                    aria-pressed={parsed.type === category.type}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      updateQuery(searchWithType(query, category.type));
                      setActive(-1);
                    }}
                    className={cn(
                      'flex min-h-11 items-center justify-center gap-1.5 px-1 py-2 text-xs sm:text-sm rounded-theme',
                      parsed.type === category.type
                        ? 'bg-brand-light text-brand'
                        : 'text-theme-secondary hover:bg-theme-hover',
                    )}
                  >
                    <Icon size={16} aria-hidden="true" className="shrink-0" />
                    {category.label}
                  </button>
                );
              })}
            </div>
            <div
              className={cn(
                'max-h-[50dvh] overflow-y-auto overscroll-contain',
                ready && loading && 'min-h-16',
              )}
            >
              {!ready ? (
                <p
                  className="px-3 py-3 text-sm text-theme-secondary"
                  title="Маски * и ? — для файлов и папок, например /f *.gif. Для людей — буквальные символы."
                >
                  Введите от 2 до 128 символов.
                </p>
              ) : loading ? (
                <p role="status" className="p-4 text-sm text-theme-muted motion-safe:animate-pulse">
                  Ищем…
                </p>
              ) : error ? (
                <div role="alert" className="p-3 text-sm text-theme-secondary">
                  {error}
                  <Button onClick={retry} variant="secondary" size="sm">
                    Повторить
                  </Button>
                </div>
              ) : (
                <div
                  className="search-results"
                  id={listID}
                  role="listbox"
                  aria-label="Результаты поиска"
                >
                  {entries.length === 0 && (
                    <p className="p-3 text-sm text-theme-muted">Ничего не найдено</p>
                  )}
                  {(['files', 'directories', 'users'] as SearchKind[]).map((kind) =>
                    data?.[kind].items.length ? (
                      <div
                        key={kind}
                        role="group"
                        aria-label={searchCategories.find((c) => c.type === kind)?.label}
                      >
                        <p className="px-3 pt-2 text-xs font-medium text-theme-muted">
                          {searchCategories.find((c) => c.type === kind)?.label}
                        </p>
                        {data[kind].items.map((item) => {
                          const index = entries.findIndex(
                            (entry) => entry.kind === kind && entry.item.id === item.id,
                          );
                          const Icon =
                            kind === 'files' ? File : kind === 'directories' ? Folder : User;
                          return (
                            <button
                              id={`${listID}-${index}`}
                              role="option"
                              aria-label={
                                kind === 'users'
                                  ? `${[item.first_name, item.second_name].filter(Boolean).join(' ') || item.name}, @${item.username || item.name}, Пригласить`
                                  : undefined
                              }
                              aria-selected={selected === index}
                              key={item.id}
                              type="button"
                              onClick={() => choose(kind, item)}
                              className={cn(
                                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm',
                                selected === index ? 'bg-theme-hover' : 'hover:bg-theme-hover',
                              )}
                            >
                              <Icon size={17} className="text-brand shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-theme-primary">
                                  {kind === 'users'
                                    ? [item.first_name, item.second_name]
                                        .filter(Boolean)
                                        .join(' ') || item.name
                                    : item.name}
                                </span>
                                <span className="block truncate text-xs text-theme-muted">
                                  {kind === 'users' ? `@${item.username}` : item.parent_name}
                                </span>
                              </span>
                              {kind === 'users' && (
                                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-theme px-2 py-1 text-xs text-brand">
                                  <UserPlus size={16} aria-hidden="true" />
                                  <span className="hidden min-[390px]:inline">Пригласить</span>
                                </span>
                              )}
                              {kind !== 'users' && (
                                <span className="hidden sm:flex shrink-0 flex-col items-end gap-0.5 text-xs text-theme-muted tabular-nums">
                                  <span>{formatFileSize(item.size)}</span>
                                  <time dateTime={item.updated_at}>
                                    {formatDate(item.updated_at)}
                                  </time>
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : null,
                  )}
                </div>
              )}
            </div>
            {ready && (
              <button
                type="button"
                onClick={showAll}
                className="w-full text-left px-3 py-2 text-sm text-brand hover:bg-theme-hover border-t border-theme"
              >
                Все результаты →{' '}
                <span className="float-right text-xs text-theme-muted">Ctrl/⌘ + Enter</span>
              </button>
            )}
          </div>
        )}
      </div>
      <InviteUserModal user={invite} onClose={() => setInvite(null)} />
    </>
  );
};
