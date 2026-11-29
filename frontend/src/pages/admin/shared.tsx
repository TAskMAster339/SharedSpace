import React, { useEffect, useState } from 'react';
import { Alert, Button, Group, Loader, Text } from '@mantine/core';
import { AccountRole, AccountSettings, adminGet } from '../../api/admin';
import { useAuthStore } from '../../store/authStore';

export const roleLabels: Record<AccountRole, string> = {
  common: 'Обычный',
  premium: 'Премиум',
  admin: 'Администратор',
};

export const accountFields: Record<keyof AccountSettings, string> = {
  username: 'Логин',
  first_name: 'Имя',
  second_name: 'Фамилия',
  email: 'Email',
  role: 'Роль',
  activated: 'Аккаунт активирован',
  storage_quota: 'Квота хранилища, байт',
  share_links_quota: 'Квота публичных ссылок',
  shared_dirs_quota: 'Квота общих директорий',
};

export function accountValue(account: AccountSettings, field: keyof AccountSettings) {
  switch (field) {
    case 'role':
      return roleLabels[account.role];
    case 'activated':
      return account.activated ? 'Да' : 'Нет';
    default:
      return String(account[field] ?? '—');
  }
}

export function changedFields(before: AccountSettings, after: AccountSettings) {
  return (Object.keys(accountFields) as (keyof AccountSettings)[]).filter(
    (field) => before[field] !== after[field],
  );
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Запрос не выполнен';
}

export const displayNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const displayDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function useAdminQuery<T>(path: string, query = '') {
  const token = useAuthStore((state) => state.accessToken);
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{
    key: string;
    token: string;
    data?: T;
    error?: unknown;
  }>();
  const key = path + '?' + query + '#' + revision;

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    adminGet<T>(path + (query && '?' + query), token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResponse({ key, token, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResponse({ key, token, error });
      });
    return () => controller.abort();
  }, [key, path, query, token]);

  const current = response?.key === key && response.token === token ? response : undefined;
  return { ...current, reload: () => setRevision((value) => value + 1) };
}

export function QueryStatus({ error, retry }: { error?: unknown; retry: () => void }) {
  if (error) {
    return (
      <Alert color="red" role="alert">
        <Group justify="space-between">
          <Text size="sm">{errorMessage(error)}</Text>
          <Button onClick={retry} variant="subtle" color="red" size="compact-sm">
            Повторить
          </Button>
        </Group>
      </Alert>
    );
  }
  return (
    <Group role="status" gap="xs">
      <Loader size="xs" />
      <Text size="sm">Загрузка…</Text>
    </Group>
  );
}

export function PageControls({
  page,
  hasMore,
  setPage,
  showSinglePage = false,
}: {
  page: number;
  hasMore: boolean;
  setPage: (value: number) => void;
  showSinglePage?: boolean;
}) {
  if (page === 1 && !hasMore && !showSinglePage) return null;
  return (
    <Group justify="space-between" component="nav" aria-label="Страницы">
      <Button variant="default" disabled={page === 1} onClick={() => setPage(page - 1)}>
        Назад
      </Button>
      <Text size="sm">Страница {page}</Text>
      <Button variant="default" disabled={!hasMore} onClick={() => setPage(page + 1)}>
        Дальше
      </Button>
    </Group>
  );
}
