import React, { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import { Account } from '../../api/admin';
import { apiRequest } from '../../api/client';
import { Plans, Subscription, rubles, usePlanData } from '../../api/subscriptions';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { displayDate, errorMessage, QueryStatus, useAdminQuery } from './shared';

const fields = [
  ['monthly_price', 'Цена за месяц, ₽', -2147483648, 2147483647],
  ['storage_gb', 'Хранилище, ГБ', 5, 8388607],
  ['shared_dirs_quota', 'Общие папки', 5, 2147483647],
  ['share_links_quota', 'Ссылки', 100, 2147483647],
] as const;

export function AdminPlans() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, failed, retry } = usePlanData<Plans>('/plans');
  const [draft, setDraft] = useState<Partial<Record<keyof Plans, string>>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!data)
    return (
      <QueryStatus
        error={failed ? new Error('Не удалось получить условия') : undefined}
        retry={retry}
      />
    );
  const values = fields.map(([key, label, min, max]) => {
    const raw = draft[key] ?? String(data[key]);
    const value = Number(raw);
    return {
      key,
      label,
      raw,
      value,
      min,
      max,
      valid: /^-?\d+$/.test(raw) && value >= min && value <= max,
      changed: value !== data[key],
      lower: key !== 'monthly_price' && value < data[key],
    };
  });
  const changes = values.filter((f) => f.changed);
  const lowering = changes.some((f) => f.lower);
  const valid = values.every((f) => f.valid);
  async function save() {
    if (!token || !valid || busy || changes.length === 0) return;
    if (lowering && !confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/admin/plans/premium', {
        token,
        method: 'PATCH',
        body: JSON.stringify(Object.fromEntries(changes.map((f) => [f.key, f.value]))),
      });
      setDraft({});
      setConfirm(false);
      retry();
      useToastStore.getState().showToast('Условия Premium обновлены');
    } catch (e) {
      useToastStore.getState().showToast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack align="flex-start">
      <Title order={2} size="h4">
        Условия Premium
      </Title>
      <Text>
        Изменения действуют сразу для новых и текущих подписчиков. Более высокие личные квоты
        сохранятся.
      </Text>
      <div className="grid w-full max-w-2xl gap-4 sm:grid-cols-2">
        {values.map(({ key, label, raw, min, max, valid }) => (
          <TextInput
            key={key}
            label={label}
            value={raw}
            disabled={busy}
            onChange={(e) => {
              setConfirm(false);
              setDraft({ ...draft, [key]: e.target.value.replace('−', '-') });
            }}
            error={!valid && 'Целое число от ' + min + ' до ' + max}
          />
        ))}
      </div>
      {values[0].valid && <Text>За год · {rubles(values[0].value * 12)}</Text>}
      {confirm && lowering && (
        <Text role="alert" c="orange">
          После снижения лимитов у части пользователей могут остановиться загрузки или создание
          новых папок и ссылок. Существующие файлы и ссылки сохранятся.
        </Text>
      )}
      <Group>
        <Button disabled={!valid || !changes.length} loading={busy} onClick={save}>
          {confirm && lowering ? 'Подтвердить снижение' : 'Сохранить условия'}
        </Button>
        <Button
          variant="default"
          disabled={busy || !Object.keys(draft).length}
          onClick={() => {
            setDraft({});
            setConfirm(false);
          }}
        >
          Сбросить
        </Button>
      </Group>
      <Text>
        Управление сроком подписки доступно в карточке пользователя. Оплата пока отключена.
      </Text>
    </Stack>
  );
}
const labels = { grant: 'Выдача', extend: 'Продление', revoke: 'Отзыв', expire: 'Истечение' };
export function AccountSubscription({ account }: { account: Account }) {
  const path = '/users/' + account.id + '/subscription';
  const { data, error, reload } = useAdminQuery<Subscription>(path);
  const token = useAuthStore((s) => s.accessToken);
  const [days, setDays] = useState('30');
  const [operation, setOperation] = useState<{ revoke: boolean; operation_id: string }>();
  const [busy, setBusy] = useState(false);
  const active = data?.role === 'premium' && !!data.expires_at;
  const valid = /^\d+$/.test(days) && Number(days) > 0 && Number(days) <= 36500;
  async function save() {
    if (!operation || busy || !token) return;
    setBusy(true);
    try {
      await apiRequest('/admin' + path, {
        token,
        method: 'POST',
        body: JSON.stringify({
          plan: 'premium',
          ...operation,
          duration_days: operation.revoke ? 0 : Number(days),
        }),
      });
      setOperation(undefined);
      reload();
      useToastStore.getState().showToast('Подписка обновлена');
    } catch (e) {
      useToastStore.getState().showToast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-4 rounded-theme border border-theme p-3">
      <Stack gap="xs">
        <Text fw={600}>Подписка Premium</Text>
        {!data ? (
          <QueryStatus error={error} retry={reload} />
        ) : (
          <>
            <Text size="sm">
              {account.role !== 'common'
                ? account.role === 'admin'
                  ? 'Premium действует, пока у пользователя есть роль администратора'
                  : 'Бессрочный Premium'
                : active
                  ? 'До ' + displayDate.format(new Date(data.expires_at!))
                  : 'Нет активной подписки'}
            </Text>
            {account.role === 'common' &&
              (operation ? (
                <>
                  <Text>
                    {operation.revoke
                      ? 'Отозвать Premium сейчас?'
                      : (active ? 'Продлить' : 'Выдать') + ' Premium на ' + days + ' дн.?'}
                  </Text>
                  <Group>
                    <Button
                      disabled={busy}
                      variant="default"
                      onClick={() => setOperation(undefined)}
                    >
                      Отмена
                    </Button>
                    <Button loading={busy} onClick={save}>
                      Подтвердить подписку
                    </Button>
                  </Group>
                </>
              ) : (
                <Group align="flex-end">
                  <TextInput
                    label="Срок в днях"
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    error={!valid && 'От 1 до 36 500'}
                  />
                  <Button
                    disabled={!valid}
                    onClick={() =>
                      setOperation({ operation_id: crypto.randomUUID(), revoke: false })
                    }
                  >
                    {active ? 'Продлить' : 'Выдать'}
                  </Button>
                  {active && (
                    <Button
                      color="red"
                      variant="subtle"
                      onClick={() =>
                        setOperation({ operation_id: crypto.randomUUID(), revoke: true })
                      }
                    >
                      Отозвать
                    </Button>
                  )}
                </Group>
              ))}
            {!!data.history?.length && (
              <details>
                <summary className="cursor-pointer">История подписки</summary>
                {data.history.map((e) => (
                  <Text key={e.created_at} size="sm">
                    {displayDate.format(new Date(e.created_at))} · {labels[e.kind]} · срок до{' '}
                    {displayDate.format(new Date(e.expires_at))}
                  </Text>
                ))}
              </details>
            )}
            <Text size="xs" c="dimmed">
              Ниже указаны базовая роль и квоты без временного Premium.
            </Text>
          </>
        )}
      </Stack>
    </div>
  );
}
