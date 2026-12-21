import React, { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import { Account } from '../../api/admin';
import { apiRequest } from '../../api/client';
import { Plans, Subscription, rubles, usePlanData } from '../../api/subscriptions';
import { useToastStore } from '../../hooks/useToast';
import { useAuthStore } from '../../store/authStore';
import { displayDate, errorMessage, QueryStatus, useAdminQuery } from './shared';

export function AdminPlans() {
  const token = useAuthStore((s) => s.accessToken);
  const { data, failed, retry } = usePlanData<Plans>('/plans');
  const [value, setValue] = useState<string>();
  const [busy, setBusy] = useState(false);
  const price = value ?? String(data?.monthly_price);
  const valid =
    /^-?\d+$/.test(price) && Number(price) >= -2147483648 && Number(price) <= 2147483647;
  if (!data)
    return (
      <QueryStatus
        error={failed ? new Error('Не удалось получить цену') : undefined}
        retry={retry}
      />
    );
  async function save() {
    if (!token || !valid || busy) return;
    setBusy(true);
    try {
      await apiRequest('/admin/plans/premium', {
        token,
        method: 'PATCH',
        body: JSON.stringify({ monthly_price: Number(price) }),
      });
      setValue(undefined);
      retry();
      useToastStore.getState().showToast('Цена Premium обновлена');
    } catch (e) {
      useToastStore.getState().showToast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack align="flex-start">
      <Title order={2} size="h4">
        Подписки
      </Title>
      <Text>Цена Premium на главной странице и в разделе «Тарифы». Покупка пока недоступна.</Text>
      <TextInput
        label="Цена за месяц, ₽"
        value={price}
        disabled={busy}
        onChange={(e) => setValue(e.target.value.replace('−', '-'))}
        error={!valid && 'Введите целое число рублей'}
      />
      {valid && <Text>За год · {rubles(Number(price) * 12)}</Text>}
      <Button
        disabled={!valid || Number(price) === data.monthly_price}
        loading={busy}
        onClick={save}
      >
        Сохранить цену
      </Button>
      <Text>Выдать, продлить или отозвать Premium можно в карточке аккаунта.</Text>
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
                ? 'Бессрочная роль · ' + account.role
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
