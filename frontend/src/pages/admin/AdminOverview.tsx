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
import { Overview } from '../../api/admin';
import { formatFileSize } from '../../utils/format';
import { displayNumber, QueryStatus, roleLabels, useAdminQuery } from './shared';

export function AdminOverview() {
  const { data, error, reload } = useAdminQuery<Overview>('/overview');
  if (!data) return <QueryStatus error={error} retry={reload} />;

  const metrics = [
    { label: 'Пользователи', value: displayNumber.format(data.users) },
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
          Показатели хранилища
        </Title>
        <Button variant="default" size="compact-sm" onClick={reload}>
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
    </Stack>
  );
}
