import React, { FormEvent, useState } from 'react';
import { Alert, Button, Group, Modal, Stack, Table, Text, Textarea, Title } from '@mantine/core';
import { ArrowLeft, File, Folder } from 'lucide-react';
import { Account, Contents, deleteAdminFile, DirectoryEntry } from '../../api/admin';
import { useAuthStore } from '../../store/authStore';
import { formatFileSize } from '../../utils/format';
import { AdminFilePreview } from './AdminFilePreview';
import { displayDate, errorMessage, PageControls, QueryStatus, useAdminQuery } from './shared';

function DeleteDialog({
  file,
  path,
  onCancel,
  onDelete,
}: {
  file: DirectoryEntry;
  path: string;
  onCancel: () => void;
  onDelete: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onDelete(reason.trim());
    } catch (error) {
      setError(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Modal
      opened
      title="Удалить файл окончательно?"
      onClose={onCancel}
      withCloseButton={!busy}
      closeButtonProps={{ 'aria-label': 'Закрыть' }}
      closeOnEscape={!busy}
      closeOnClickOutside={false}
    >
      <form onSubmit={submit}>
        <Stack>
          <div>
            <Text fw={600} className="break-all">
              {file.name}
            </Text>
            <Text size="sm" c="dimmed" className="break-words">
              {path}
            </Text>
          </div>
          <Alert color="red">
            Файл и его версии будут удалены. Ссылки на файл перестанут работать.
          </Alert>
          <Textarea
            label="Причина удаления"
            description="Причина будет записана в журнал."
            value={reason}
            maxLength={500}
            required
            onChange={(event) => setReason(event.currentTarget.value)}
          />
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button data-autofocus variant="default" disabled={busy} onClick={onCancel}>
              Отмена
            </Button>
            <Button type="submit" color="red" loading={busy} disabled={!reason.trim()}>
              Удалить окончательно
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export function AdminFiles({ account, onBack }: { account: Account; onBack: () => void }) {
  const token = useAuthStore((state) => state.accessToken);
  const [mode, setMode] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('name');
  const [directory, setDirectory] = useState('');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<DirectoryEntry>();
  const [preview, setPreview] = useState<DirectoryEntry>();
  const [notice, setNotice] = useState('');
  const query = new URLSearchParams({
    mode,
    q,
    sort,
    directory_id: directory,
    page: String(page),
  }).toString();
  const { data, error, reload } = useAdminQuery<Contents>(`/users/${account.id}/contents`, query);
  const current = data?.path.at(-1)?.id;

  function openDirectory(id: string) {
    setDirectory(id);
    setQ('');
    setPreview(undefined);
    setPage(1);
    setNotice('');
  }

  async function remove(reason: string) {
    if (!token || !target || !current) return;
    await deleteAdminFile(token, account.id, current, target, reason);
    setNotice(`Файл «${target.name}» удалён`);
    setTarget(undefined);
    if (data?.items.length === 1 && page > 1) setPage(page - 1);
    else reload();
  }

  return (
    <Stack>
      <Group align="center">
        <Button variant="subtle" leftSection={<ArrowLeft size={16} />} onClick={onBack}>
          К пользователям
        </Button>
        <Title order={2} size="h4" className="break-all">
          {account.username}
        </Title>
      </Group>
      <Group gap="xs">
        {[
          ['', 'Хранилище'],
          ['owned', 'Все файлы пользователя'],
          ['shared', 'Общие папки'],
        ].map(([value, label]) => (
          <Button
            key={value}
            variant={mode === value ? 'filled' : 'default'}
            onClick={() => {
              setMode(value);
              openDirectory('');
            }}
          >
            {label}
          </Button>
        ))}
      </Group>
      <Group>
        <input
          type="search"
          aria-label="Поиск по имени"
          placeholder="Поиск по имени"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Сортировка файлов"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
        >
          <option value="name">По имени</option>
          <option value="date">Сначала новые</option>
          <option value="size">По размеру</option>
        </select>
      </Group>
      {notice && (
        <Text role="status" size="sm" c="teal" className="break-all">
          {notice}
        </Text>
      )}
      {!data ? (
        <QueryStatus error={error} retry={reload} />
      ) : (
        <>
          <Group component="nav" aria-label="Путь к папке" gap={6}>
            {data.path.map(({ id, name }, index) => (
              <React.Fragment key={id}>
                {index > 0 && <span aria-hidden="true">/</span>}
                {id === current ? (
                  <Text aria-current="page" fw={600} size="sm" className="break-all">
                    {name}
                  </Text>
                ) : (
                  <Button variant="subtle" size="compact-sm" onClick={() => openDirectory(id)}>
                    {name}
                  </Button>
                )}
              </React.Fragment>
            ))}
          </Group>
          {data.items.length === 0 ? (
            <Text c="dimmed">Ничего не найдено</Text>
          ) : (
            <div className="min-w-0">
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Имя</Table.Th>
                    <Table.Th className="hidden lg:table-cell">Владелец</Table.Th>
                    <Table.Th className="hidden md:table-cell">Объём</Table.Th>
                    {!mode && <Table.Th>Действия</Table.Th>}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.items.map((entry) => (
                    <Table.Tr key={entry.kind + entry.id}>
                      <Table.Td>
                        {entry.kind === 'directory' ? (
                          <button
                            type="button"
                            className="flex items-center gap-2 text-left font-medium hover:underline"
                            onClick={() => openDirectory(entry.id)}
                          >
                            <Folder size={17} className="shrink-0 text-brand" aria-hidden="true" />
                            <span className="break-all">{entry.name}</span>
                          </button>
                        ) : (
                          <Group gap="xs" wrap="nowrap">
                            <File size={17} className="shrink-0" aria-hidden="true" />
                            <div className="min-w-0 break-all">
                              <button
                                type="button"
                                aria-label={`Открыть ${entry.name}`}
                                className="rounded-theme text-left text-sm font-medium text-brand hover:underline"
                                onClick={() => setPreview(entry)}
                              >
                                {entry.name}
                              </button>
                              <Text size="xs" c="dimmed">
                                {entry.location} · {entry.mime_type} ·{' '}
                                {displayDate.format(new Date(entry.updated_at))}
                              </Text>
                              <Text size="xs" c="dimmed" className="lg:hidden">
                                {entry.owner_username}{' '}
                                <span className="md:hidden">
                                  · {formatFileSize(Number(entry.size))}
                                </span>
                              </Text>
                            </div>
                          </Group>
                        )}
                      </Table.Td>
                      <Table.Td className="hidden break-all lg:table-cell">
                        {entry.owner_username}
                      </Table.Td>
                      <Table.Td className="hidden whitespace-nowrap md:table-cell">
                        {formatFileSize(Number(entry.size))}
                      </Table.Td>
                      <Table.Td>
                        {!mode && entry.kind === 'file' && (
                          <Button
                            variant="subtle"
                            color="red"
                            size="compact-sm"
                            aria-label={`Удалить ${entry.name}`}
                            onClick={() => setTarget(entry)}
                          >
                            Удалить
                          </Button>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          )}
          <PageControls page={page} hasMore={data.has_more} setPage={setPage} />
          {preview && (preview.directory_id || current) && (
            <AdminFilePreview
              file={preview}
              owner={account.id}
              mode={mode}
              directory={preview.directory_id || current || ''}
              onClose={() => setPreview(undefined)}
            />
          )}
          {target && (
            <DeleteDialog
              file={target}
              path={data.path.map(({ name }) => name).join(' / ')}
              onCancel={() => setTarget(undefined)}
              onDelete={remove}
            />
          )}
        </>
      )}
    </Stack>
  );
}
