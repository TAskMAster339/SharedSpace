import React, { useState } from 'react';
import { Button, Group, Stack } from '@mantine/core';
import { ApiError, apiRequest } from '../../api/client';
import { categories, Inbox, ReplyTemplate, statuses, Ticket } from '../../api/feedback';
import { useAuthStore } from '../../store/authStore';
import { displayDate, errorMessage, PageControls, QueryStatus, useAdminQuery } from './shared';

const delivery = {
  sent: 'Отправлено',
  failed: 'Ошибка отправки',
  pending: 'Отправка не подтверждена',
};
const empty: ReplyTemplate = { id: 0, title: '', message: '' };
export function renderReply(message: string, item: Ticket) {
  return message.replace(/\{(name|id)\}/g, (_, key) =>
    key === 'name' ? item.name || item.username || 'пользователь' : String(item.id),
  );
}
export function AdminFeedback({ refresh }: { refresh: () => void }) {
  const token = useAuthStore((s) => s.accessToken);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [selected, select] = useState<Ticket>();
  const [draft, setDraft] = useState('');
  const [template, edit] = useState<ReplyTemplate>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState('');
  const { data, error, reload } = useAdminQuery<Inbox>(
    '/feedback',
    new URLSearchParams({ q, status, category, page: String(page) }).toString(),
  );
  const item = data?.items.find((i) => i.id === selected?.id) ?? selected;
  function reset() {
    setPage(1);
    select(undefined);
    setProblem('');
  }
  async function save(path: string, body: unknown, done: () => void, method = 'POST') {
    if (!token || busy) return;
    setBusy(true);
    setProblem('');
    try {
      await apiRequest('/admin/feedback/' + path, { token, method, body: JSON.stringify(body) });
      done();
      refresh();
    } catch (e) {
      if (e instanceof ApiError && [502, 503].includes(e.status)) setAttempt('');
      setProblem(errorMessage(e));
    } finally {
      setBusy(false);
      reload();
    }
  }
  function change(t: Ticket, value: Ticket['status'], open = false) {
    return save(
      String(t.id),
      { status: value, open },
      () => select({ ...t, status: value }),
      'PATCH',
    );
  }
  function send(resolve: boolean) {
    if (!item) return;
    const id = attempt || crypto.randomUUID();
    setAttempt(id);
    void save(item.id + '/replies', { id, resolve, message: draft }, () => {
      setDraft('');
      setAttempt('');
      select({
        ...item,
        status: resolve ? 'resolved' : item.status,
        replies: [
          ...item.replies,
          {
            id,
            author: 'Вы',
            delivery: 'sent',
            created_at: new Date().toISOString(),
            message: draft,
          },
        ],
      });
    });
  }
  function draftText(value: string) {
    setDraft(value);
    setAttempt('');
  }
  const options = (labels: Record<string, string>) =>
    Object.entries(labels).map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    ));
  return (
    <Stack>
      <Group justify="space-between">
        <h2 className="text-xl font-semibold">Обратная связь</h2>
        <Button
          variant="default"
          onClick={() => {
            edit(template ? undefined : empty);
            setProblem('');
          }}
        >
          {template ? 'К обращениям' : 'Шаблоны ответов'}
        </Button>
      </Group>
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
      {!template && (
        <Group gap="xs">
          <input
            className="w-full sm:min-w-48 sm:flex-1"
            type="search"
            aria-label="Поиск обращений"
            placeholder="Номер, почта или текст"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              reset();
            }}
          />
          <select
            aria-label="Фильтр по статусу"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              reset();
            }}
          >
            <option value="">Все статусы</option>
            {options(statuses)}
          </select>
          <select
            aria-label="Фильтр по категории"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              reset();
            }}
          >
            <option value="">Все категории</option>
            {options(categories)}
          </select>
          <Button
            variant="default"
            onClick={() => {
              reload();
              refresh();
            }}
          >
            Обновить
          </Button>
        </Group>
      )}
      {!data ? (
        <QueryStatus error={error} retry={reload} />
      ) : template ? (
        <Stack>
          <select
            aria-label="Редактировать шаблон"
            value={template.id}
            onChange={(e) =>
              edit(data.templates.find((t) => t.id === Number(e.target.value)) ?? empty)
            }
          >
            <option value="0">Новый шаблон</option>
            {data.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <label>
            Название
            <input
              className="block w-full"
              maxLength={100}
              value={template.title}
              onChange={(e) => edit({ ...template, title: e.target.value })}
            />
          </label>
          <label>
            Текст шаблона
            <textarea
              className="block w-full"
              rows={6}
              maxLength={3000}
              value={template.message}
              onChange={(e) => edit({ ...template, message: e.target.value })}
            />
          </label>
          <p className="text-sm text-theme-secondary">
            {'Используйте {name} для имени и {id} для номера обращения.'}
          </p>
          <Button
            disabled={busy || !template.title.trim() || !template.message.trim()}
            onClick={() => save('templates', template, () => edit(undefined))}
          >
            Сохранить шаблон
          </Button>
        </Stack>
      ) : (
        <>
          <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(260px,34%)_1fr]">
            <div className={item ? 'hidden xl:block' : ''}>
              {!data.items.length && <p>Обращений нет</p>}
              <div className="max-h-[60vh] overflow-y-auto">
                {data.items.map((t) => (
                  <button
                    key={t.id}
                    disabled={busy}
                    className={
                      'block w-full border-b border-theme p-3 text-left hover:bg-theme-hover ' +
                      (item?.id === t.id ? 'bg-brand-light' : '')
                    }
                    onClick={() => {
                      if (item?.id === t.id) return;
                      draftText('');
                      setProblem('');
                      if (t.status === 'new') void change(t, 'read', true);
                      else select(t);
                    }}
                  >
                    <span className="flex justify-between gap-2 text-xs text-theme-secondary">
                      <span>
                        №{t.id} · {categories[t.category]}
                      </span>
                      {displayDate.format(new Date(t.created_at))}
                    </span>
                    <span className="my-1 block truncate font-semibold">{t.subject}</span>
                    <span className="block truncate text-sm">{t.name || t.email}</span>
                    <span className="text-xs font-medium text-brand">{statuses[t.status]}</span>
                  </button>
                ))}
              </div>
              <PageControls
                page={page}
                hasMore={data.has_more}
                setPage={(p) => {
                  select(undefined);
                  setPage(p);
                }}
              />
            </div>
            {item ? (
              <article className="min-w-0 space-y-4 break-words">
                <button className="text-brand xl:hidden" onClick={() => select(undefined)}>
                  ← К списку
                </button>
                <Group justify="space-between">
                  <strong>
                    №{item.id} · {categories[item.category]}
                  </strong>
                  <select
                    disabled={busy}
                    aria-label="Статус обращения"
                    value={item.status}
                    onChange={(e) => change(item, e.target.value as Ticket['status'])}
                  >
                    {options(statuses)}
                  </select>
                </Group>
                <h3 className="text-xl font-semibold">{item.subject}</h3>
                <p className="text-sm text-theme-secondary">
                  {item.name && item.name + ' · '} {item.username || 'Гость'} · {item.email} ·{' '}
                  {displayDate.format(new Date(item.created_at))}
                </p>
                {!item.receipt_sent && (
                  <p className="text-sm text-danger">
                    Не удалось отправить письмо о получении обращения
                  </p>
                )}
                <p className="whitespace-pre-wrap">{item.message}</p>
                {item.replies.map((r) => (
                  <div key={r.id} className="border-l-2 border-theme pl-3">
                    <p className="text-xs text-theme-secondary">
                      {r.author} · {displayDate.format(new Date(r.created_at))} ·{' '}
                      {delivery[r.delivery]}
                    </p>
                    <p className="whitespace-pre-wrap">{r.message}</p>
                    {r.delivery === 'failed' && (
                      <button className="text-brand" onClick={() => draftText(r.message)}>
                        Вернуть в редактор
                      </button>
                    )}
                  </div>
                ))}
                <select
                  className="w-full"
                  aria-label="Шаблон ответа"
                  value=""
                  onChange={(e) =>
                    draftText(
                      renderReply(
                        data.templates.find((t) => t.id === Number(e.target.value))?.message || '',
                        item,
                      ),
                    )
                  }
                >
                  <option value="">Выбрать шаблон ответа</option>
                  {data.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <textarea
                  className="block w-full"
                  rows={5}
                  aria-label="Ответ"
                  placeholder="Напишите ответ…"
                  maxLength={3000}
                  value={draft}
                  onChange={(e) => draftText(e.target.value)}
                />
                <Group gap="xs">
                  <Button disabled={busy || !draft.trim()} onClick={() => send(false)}>
                    Отправить
                  </Button>
                  <Button
                    variant="default"
                    disabled={busy || !draft.trim()}
                    onClick={() => send(true)}
                  >
                    Отправить и решить
                  </Button>
                  <Button variant="subtle" disabled={busy} onClick={() => change(item, 'closed')}>
                    Закрыть без ответа
                  </Button>
                </Group>
              </article>
            ) : (
              <p className="hidden py-12 text-center text-theme-secondary xl:block">
                Выберите обращение из списка
              </p>
            )}
          </div>
        </>
      )}
    </Stack>
  );
}
