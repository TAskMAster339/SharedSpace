import React from 'react';
import {
  Button,
  Card,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { Overview, AuditEvent, Page } from '../../api/admin';
import { formatFileSize } from '../../utils/format';
import { displayNumber, QueryStatus, roleLabels, useAdminQuery } from './shared';

export function AdminOverview({
  data,
  error,
  reload,
}: {
  data?: Overview;
  error?: unknown;
  reload: () => void;
}) {
  const recent = useAdminQuery<Page<AuditEvent>>('/audit');
  if (!data) return <QueryStatus error={error} retry={reload} />;

  const metrics = [
    {
      label: 'Пользователи',
      value: displayNumber.format(data.users) + ' · ' + data.active + ' активных',
    },
    {
      label: 'Занято в хранилище',
      value: formatFileSize(Number(data.storage_used)),
      average: formatFileSize(Number(data.average_storage_used)),
    },
    {
      label: 'Публичные ссылки',
      value: displayNumber.format(data.share_links),
      average: displayNumber.format(data.average_share_links),
    },
    {
      label: 'Общие директории',
      value: displayNumber.format(data.shared_directories),
      average: displayNumber.format(data.average_shared_directories),
    },
  ];

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Title order={2} size="h4">
          Сводка
        </Title>
        <Button
          variant="default"
          size="compact-sm"
          onClick={() => {
            reload();
            recent.reload();
          }}
        >
          Обновить
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }}>
        {metrics.map(({ label, value, average }) => (
          <Card key={label} withBorder radius="md">
            <Text size="sm" c="dimmed">
              {label}
            </Text>
            <Text size="xl" fw={700}>
              {value}
            </Text>
            {average !== undefined && (
              <Text size="xs" c="dimmed">
                В среднем на пользователя {average}
              </Text>
            )}
          </Card>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Занятый объём включает корзину. В число ссылок входят отключённые ссылки.
      </Text>
      <Group>
        <strong>Файлов: {data.files}</strong>
        <strong>Новых обращений: {data.unread}</strong>
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        {(['registrations', 'uploads'] as const).map((key) => {
          const max = Math.max(1, ...data.activity.map((d) => d[key]));
          return (
            <figure key={key}>
              <figcaption className="mb-3 font-semibold">
                {key === 'uploads' ? 'Загрузки файлов' : 'Регистрации'} · 14 дней
              </figcaption>
              <div className="flex h-32 items-end gap-1">
                {data.activity.map((d) => (
                  <div
                    className="flex h-full min-w-0 flex-1 flex-col justify-end text-center text-xs"
                    key={d.day}
                    title={d.day + ': ' + d[key]}
                  >
                    <span>{d[key] || ''}</span>
                    <div
                      className="my-1 min-h-px bg-brand"
                      style={{ height: (d[key] / max) * 70 + '%' }}
                    />
                    <span className="text-theme-secondary">{d.day.slice(-2)}</span>
                  </div>
                ))}
              </div>
            </figure>
          );
        })}
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder radius="md">
          <Title order={3} size="h5" mb="md">
            Аккаунты по ролям
          </Title>
          <Stack gap="sm">
            {(Object.keys(data.roles) as (keyof typeof data.roles)[]).map((role) => (
              <Stack gap={4} key={role}>
                <Group justify="space-between">
                  <Text size="sm">{roleLabels[role]}</Text>
                  <Text size="sm" fw={600}>
                    {displayNumber.format(data.roles[role])}
                  </Text>
                </Group>
                <Progress value={data.role_percentages[role]} aria-label={roleLabels[role]} />
              </Stack>
            ))}
          </Stack>
        </Card>
        <Card withBorder radius="md">
          <Title order={3} size="h5" mb="md">
            Больше всего места
          </Title>
          {data.storage_leaders.length === 0 ? (
            <Text size="sm" c="dimmed">
              Хранилище пока пустое
            </Text>
          ) : (
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Пользователь</Table.Th>
                  <Table.Th>Объём</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.storage_leaders.map((account) => (
                  <Table.Tr key={account.id}>
                    <Table.Td className="break-all">{account.username}</Table.Td>
                    <Table.Td className="whitespace-nowrap">
                      {formatFileSize(Number(account.storage_used))}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Card>
      </SimpleGrid>
      <h3 className="font-semibold">Последние действия</h3>
      {!recent.data ? (
        <QueryStatus error={recent.error} retry={recent.reload} />
      ) : recent.data.items.length ? (
        recent.data.items.slice(0, 5).map((a) => (
          <div
            key={a.id}
            className="flex flex-wrap justify-between gap-2 border-b border-theme pb-2 text-sm"
          >
            <span>
              {a.actor_username} ·{' '}
              {a.action === 'file_delete' ? 'Удаление файла' : 'Изменение аккаунта'}
            </span>
            <time>{new Date(a.created_at).toLocaleString('ru-RU')}</time>
          </div>
        ))
      ) : (
        <p className="text-sm text-theme-secondary">Записей пока нет</p>
      )}
    </Stack>
  );
}
