import React, { useEffect, useId, useRef, useState } from 'react';
import { File, Folder, User } from 'lucide-react';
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

export const UserSearch: React.FC<{ className?: string }> = ({ className }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [invite, setInvite] = useState<InvitableUser | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const listID = useId();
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
    const outside = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
        setActive(-1);
      }
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, []);
  const showAll = () => {
    setOpen(false);
    setActive(-1);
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
    else navigate(`/${kind === 'files' ? 'files' : 'directories'}/${item.id}`);
  };
  return (
    <>
      <div
        ref={ref}
        className={cn('relative', className)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setOpen(false);
            setActive(-1);
          }
        }}
      >
        <SearchBar
          placeholder="Поиск файлов, папок и людей"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setOpen(true);
            setActive(-1);
          }}
          inputProps={{
            'aria-label': 'Поиск файлов, папок и людей',
            role: 'combobox',
            'aria-expanded': open,
            'aria-controls': listID,
            'aria-autocomplete': 'list',
            'aria-activedescendant': active >= 0 ? `${listID}-${active}` : undefined,
            maxLength: 520,
            onFocus: () => setOpen(true),
            onKeyDown: (event) => {
              if (event.key === 'Escape') {
                setOpen(false);
                setActive(-1);
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setOpen(true);
                setActive((value) =>
                  entries.length
                    ? value < 0
                      ? event.key === 'ArrowDown'
                        ? 0
                        : entries.length - 1
                      : (value + (event.key === 'ArrowDown' ? 1 : entries.length - 1)) %
                        entries.length
                    : -1,
                );
              }
              if (event.key === 'Enter' && ready) {
                event.preventDefault();
                if (active >= 0 && entries[active])
                  choose(entries[active].kind, entries[active].item);
                else showAll();
              }
            },
          }}
        />
        {open && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-theme-secondary rounded-theme border border-theme shadow-theme-dropdown z-30 overflow-hidden">
            <div className="flex flex-wrap gap-1 p-2 border-b border-theme">
              {searchCategories.map((category) => (
                <button
                  key={category.type}
                  type="button"
                  aria-pressed={parsed.type === category.type}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setQuery(searchWithType(query, category.type));
                    setActive(-1);
                  }}
                  className={cn(
                    'px-2 py-1 text-xs rounded-theme',
                    parsed.type === category.type
                      ? 'bg-brand-light text-brand'
                      : 'text-theme-secondary hover:bg-theme-hover',
                  )}
                >
                  {category.label}
                </button>
              ))}
            </div>
            <div className="max-h-[50vh] overflow-y-auto">
              {!ready ? (
                <p className="p-3 text-xs text-theme-muted">
                  Введите от 2 до 128 символов. Например: /f *.gif
                </p>
              ) : loading ? (
                <p role="status" className="p-3 text-sm text-theme-muted">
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
                <div id={listID} role="listbox" aria-label="Результаты поиска">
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
                              aria-selected={active === index}
                              key={item.id}
                              type="button"
                              onClick={() => choose(kind, item)}
                              className={cn(
                                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm',
                                active === index ? 'bg-theme-hover' : 'hover:bg-theme-hover',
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
                                  {kind === 'users'
                                    ? `@${item.username} · Пригласить`
                                    : item.parent_name}
                                </span>
                              </span>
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
                Все результаты →
              </button>
            )}
          </div>
        )}
      </div>
      <InviteUserModal user={invite} onClose={() => setInvite(null)} />
    </>
  );
};
