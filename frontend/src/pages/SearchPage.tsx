import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { parseSearch, searchCategories, searchWithType, SearchKind } from '../api/search';
import { useGlobalSearch } from '../hooks/useGlobalSearch';
import { InviteUserModal, InvitableUser } from '../components/InviteUserModal';
import { Button } from '../components/ui/Button';
import { SearchExplorer, SearchObject } from '../components/SearchExplorer';
import { cn } from '../utils/cn';
import SEOHead from '../components/SEOHead';

const SearchPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const parsed = parseSearch(query);
  const { data, ready, loading, error, retry, loadMore, moreErrors, loadingMore } = useGlobalSearch(
    query,
    20,
    0,
  );
  const [invite, setInvite] = useState<InvitableUser | null>(null);
  const kinds = (['files', 'directories', 'users'] as SearchKind[]).filter(
    (kind) => parsed.type === 'all' || parsed.type === kind,
  );
  const visibleKinds =
    parsed.type === 'all'
      ? kinds.filter((kind) => !!data?.[kind].items.length || !!data?.[kind].next_cursor)
      : kinds;
  return (
    <div className="space-y-5">
      <SEOHead
        title="Поиск"
        description="Поиск доступных файлов, папок и пользователей SharedSpace"
      />
      <div>
        <h1 className="text-2xl font-semibold text-theme-primary">Результаты поиска</h1>
        <p className="mt-1 text-sm text-theme-muted break-words">
          {parsed.text ? `По запросу «${parsed.text}»` : 'Введите запрос в строке поиска в шапке'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Категории поиска">
        {searchCategories.map((category) => (
          <button
            type="button"
            key={category.type}
            aria-pressed={parsed.type === category.type}
            onClick={() => setParams({ q: searchWithType(query, category.type) })}
            className={cn(
              'px-3 py-2 rounded-theme text-sm border border-theme',
              parsed.type === category.type
                ? 'bg-brand-light text-brand'
                : 'text-theme-secondary hover:bg-theme-hover',
            )}
          >
            {category.label}
          </button>
        ))}
      </div>
      {!ready ? (
        <p className="text-theme-muted">
          Введите от 2 до 128 символов. Для маски используйте * или ? — например, /f *.gif.
        </p>
      ) : loading ? (
        <p role="status" className="text-theme-muted">
          Ищем…
        </p>
      ) : error ? (
        <div role="alert" className="text-theme-secondary">
          {error}
          <Button onClick={retry}>Повторить</Button>
        </div>
      ) : (
        <SearchExplorer
          key={query}
          items={kinds
            .filter((kind) => kind !== 'users')
            .flatMap((kind) =>
              (data?.[kind].items || []).map((item) => ({ kind, item }) as SearchObject),
            )}
          onRefresh={retry}
        >
          {(renderObject) =>
            visibleKinds.length ? (
              visibleKinds.map((kind) => {
                const page = data?.[kind];
                return (
                  <section
                    key={kind}
                    aria-label={searchCategories.find((c) => c.type === kind)?.label}
                    className="p-4 rounded-theme border border-theme bg-theme-secondary space-y-3"
                  >
                    <h2 className="text-base font-medium text-theme-primary">
                      {searchCategories.find((c) => c.type === kind)?.label}
                    </h2>
                    {!page?.items.length ? (
                      <p className="text-sm text-theme-muted">Ничего не найдено</p>
                    ) : (
                      <ul className="space-y-1">
                        {page.items.map((item) => (
                          <li key={item.id}>
                            {kind === 'users' ? (
                              <div className="flex items-center gap-3 p-3 rounded-theme bg-theme-tertiary">
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-theme-primary text-sm">
                                    {[item.first_name, item.second_name]
                                      .filter(Boolean)
                                      .join(' ') || item.name}
                                  </p>
                                  <p className="text-xs text-theme-muted truncate">
                                    @{item.username}
                                  </p>
                                </div>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() =>
                                    setInvite({
                                      id: item.id,
                                      username: item.username || item.name,
                                      first_name: item.first_name,
                                      second_name: item.second_name,
                                    })
                                  }
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <UserPlus size={16} />
                                    Пригласить
                                  </span>
                                </Button>
                              </div>
                            ) : (
                              renderObject(item, kind)
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {moreErrors[kind] && (
                      <p role="alert" className="text-sm text-danger">
                        {moreErrors[kind]}
                      </p>
                    )}
                    {page?.next_cursor && (
                      <Button
                        variant="secondary"
                        disabled={loadingMore[kind]}
                        onClick={() => void loadMore(kind)}
                      >
                        {loadingMore[kind]
                          ? 'Загрузка…'
                          : moreErrors[kind]
                            ? 'Повторить загрузку'
                            : 'Показать ещё'}
                      </Button>
                    )}
                  </section>
                );
              })
            ) : (
              <p role="status" className="py-8 text-center text-theme-muted">
                Ничего не найдено
              </p>
            )
          }
        </SearchExplorer>
      )}
      <InviteUserModal user={invite} onClose={() => setInvite(null)} />
    </div>
  );
};
export default SearchPage;
