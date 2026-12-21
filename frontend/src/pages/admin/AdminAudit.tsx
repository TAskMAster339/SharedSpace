import React, { useState } from 'react';
import { Button, Group, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { AuditEvent, Page } from '../../api/admin';
import {
  accountFields,
  accountValue,
  changedFields,
  displayDate,
  PageControls,
  QueryStatus,
  useAdminQuery,
} from './shared';

const actions = {
  subscription: 'Подписка',
  price: 'Условия Premium',
  account_update: 'Изменение аккаунта',
  file_delete: 'Удаление файла',
};

function AuditDetails({ details }: Pick<AuditEvent, 'details'>) {
  if ('monthly_price' in details && details.previous_plan && details.plan) {
    return (
      <Stack gap={2}>
        {(
          [
            ['monthly_price', '₽/мес.'],
            ['storage_gb', 'ГБ'],
            ['shared_dirs_quota', 'общих папок'],
            ['share_links_quota', 'ссылок'],
          ] as const
        ).map(
          ([field, label]) =>
            details.previous_plan?.[field] !== details.plan?.[field] && (
              <Text size="sm" key={field}>
                {details.previous_plan?.[field]} → {details.plan?.[field]} {label}
              </Text>
            ),
        )}
      </Stack>
    );
  }
  if ('monthly_price' in details)
    return (
      <Text>
        {details.old_price} ₽ → {details.monthly_price} ₽
      </Text>
    );
  if ('kind' in details)
    return (
      <Text>
        {{ grant: 'Выдача', extend: 'Продление', revoke: 'Отзыв' }[details.kind]} ·{' '}
        {displayDate.format(new Date(details.expires_at))}
      </Text>
    );
  if ('reason' in details) {
    return (
      <Stack gap={4}>
        <Text size="sm" fw={600} className="break-all">
          {details.name}
        </Text>
        <Text size="xs" c="dimmed" className="break-words">
          {details.path.map(({ name }) => name).join(' / ')}
        </Text>
        <Text size="sm" className="break-words">
          {details.reason}
        </Text>
      </Stack>
    );
  }
  return (
    <ul className="grid gap-1">
      {changedFields(details.before, details.after).map((field) => (
        <li key={field} className="break-all text-sm">
          <span className="font-medium">{accountFields[field]}</span>
          {' · '}
          {accountValue(details.before, field)}
          {' → '}
          {accountValue(details.after, field)}
        </li>
      ))}
    </ul>
  );
}

export function AdminAudit() {
  const [input, setInput] = useState('');
  const [target, setTarget] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ target_id: target, action, page: String(page) }).toString();
  const { data, error, reload } = useAdminQuery<Page<AuditEvent>>('/audit', query);

  return (
    <Stack>
      <Title order={2} size="h4">
        Журнал действий
      </Title>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setTarget(input.trim());
          setPage(1);
        }}
      >
        <Group align="flex-end">
          <TextInput
            label="ID цели"
            value={input}
            onChange={(event) => setInput(event.currentTarget.value)}
          />
          <Select
            label="Действие"
            value={action}
            allowDeselect={false}
            data={[
              { value: '', label: 'Все действия' },
              ...Object.entries(actions).map(([value, label]) => ({ value, label })),
            ]}
            onChange={(value) => {
              setAction(value ?? '');
              setPage(1);
            }}
          />
          <Button type="submit">Найти</Button>
          <Button
            variant="default"
            onClick={() => {
              setInput('');
              setTarget('');
              setAction('');
              setPage(1);
              reload();
            }}
          >
            Сбросить
          </Button>
        </Group>
      </form>
      {!data ? (
        <QueryStatus error={error} retry={reload} />
      ) : (
        <>
          {data.items.length === 0 ? (
            <Text c="dimmed">Записей пока нет</Text>
          ) : (
            <Table.ScrollContainer minWidth={720}>
              <Table verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Время</Table.Th>
                    <Table.Th>Администратор</Table.Th>
                    <Table.Th>Действие</Table.Th>
                    <Table.Th>Подробности</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.items.map((event) => (
                    <Table.Tr key={event.id}>
                      <Table.Td className="whitespace-nowrap">
                        {displayDate.format(new Date(event.created_at))}
                      </Table.Td>
                      <Table.Td className="break-all">
                        <Text size="sm">{event.actor_username}</Text>
                        <Text size="xs" c="dimmed">
                          {event.actor_id}
                        </Text>
                      </Table.Td>
                      <Table.Td className="break-all">
                        <Text size="sm">{actions[event.action]}</Text>
                        <Text size="xs" c="dimmed">
                          {event.target_id}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <AuditDetails details={event.details} />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          <PageControls page={page} hasMore={data.has_more} setPage={setPage} />
        </>
      )}
    </Stack>
  );
}
