import { AccountSubscription } from './AdminSubscriptions';
import { Avatar } from '../../components/ui/Avatar';
import { ContextMenu } from '../../components/ui/ContextMenu';
import { Ellipsis, FolderOpen, UserRound } from 'lucide-react';
import React, { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { Account, AccountRole, AccountSettings, Page, saveAccount } from '../../api/admin';
import { useAuthStore } from '../../store/authStore';
import { formatFileSize } from '../../utils/format';
import {
  accountFields,
  accountValue,
  changedFields,
  displayDate,
  errorMessage,
  PageControls,
  QueryStatus,
  roleLabels,
  useAdminQuery,
} from './shared';

const roles = (Object.keys(roleLabels) as AccountRole[]).map((value) => ({
  value,
  label: roleLabels[value],
}));

function settingsOf(account: Account): AccountSettings {
  return {
    username: account.username,
    first_name: account.first_name,
    second_name: account.second_name,
    email: account.email,
    activated: account.activated,
    role: account.role,
    storage_quota: account.storage_quota,
    share_links_quota: account.share_links_quota,
    shared_dirs_quota: account.shared_dirs_quota,
  };
}

function AccountEditor({
  onBrowse,
  account,
  onClose,
  onSaved,
}: {
  account: Account;
  onBrowse: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const token = useAuthStore((state) => state.accessToken);
  const before = settingsOf(account);
  const [draft, setDraft] = useState(before);
  const [confirmation, setConfirmation] = useState<AccountSettings>();
  const backButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirmation) backButton.current?.focus();
  }, [confirmation]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const updateField = <K extends keyof AccountSettings>(field: K, value: AccountSettings[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));
  const fields = changedFields(before, confirmation ?? draft);

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quota = draft.storage_quota.trim().replace(/^0+(?=\d)/, '');
    const normalized = {
      ...draft,
      username: draft.username === before.username ? before.username : draft.username.trim(),
      first_name:
        draft.first_name === before.first_name
          ? before.first_name
          : draft.first_name?.trim() || null,
      second_name:
        draft.second_name === before.second_name
          ? before.second_name
          : draft.second_name?.trim() || null,
      email: draft.email === before.email ? before.email : draft.email.trim().toLowerCase(),
      storage_quota: quota,
    };
    if (
      !normalized.username ||
      !/^\d{1,19}$/.test(quota) ||
      (quota.length === 19 && quota > '9223372036854775807') ||
      [draft.share_links_quota, draft.shared_dirs_quota].some(
        (value) => !Number.isInteger(value) || value < 0 || value > 2147483647,
      )
    ) {
      setError('Проверьте логин и допустимые значения квот');
      return;
    }
    if (changedFields(before, normalized).length === 0) {
      setError('Нет изменений для сохранения');
      return;
    }
    setError('');
    setConfirmation(normalized);
  }

  async function save() {
    if (!token || !confirmation || busy) return;
    setBusy(true);
    setError('');
    try {
      await saveAccount(token, account.id, before, confirmation);
      onSaved();
    } catch (error) {
      setError(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Modal
      opened
      onClose={onClose}
      closeOnClickOutside={false}
      closeOnEscape={!busy}
      withCloseButton={!busy}
      closeButtonProps={{ 'aria-label': 'Закрыть' }}
      title={confirmation ? 'Подтвердите изменения' : `Аккаунт · ${account.username}`}
      size="lg"
    >
      {confirmation ? (
        <Stack>
          <Alert color="yellow">
            Изменения вступят в силу после подтверждения и появятся в журнале.
          </Alert>
          <dl className="grid gap-2 text-sm">
            {fields.map((field) => (
              <div key={field} className="rounded-theme border border-theme p-3">
                <dt className="font-medium">{accountFields[field]}</dt>
                <dd className="break-all">
                  <span className="text-theme-muted">{accountValue(before, field)}</span>
                  {' → '}
                  {accountValue(confirmation, field)}
                </dd>
              </div>
            ))}
          </dl>
          {error && (
            <Alert color="red" role="alert">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button
              ref={backButton}
              variant="default"
              disabled={busy}
              onClick={() => {
                setError('');
                setConfirmation(undefined);
              }}
            >
              Назад
            </Button>
            <Button loading={busy} onClick={save}>
              Подтвердить
            </Button>
          </Group>
        </Stack>
      ) : (
        <>
          <AccountSubscription account={account} />
          <form onSubmit={review}>
            <Stack>
              <dl className="grid gap-2 rounded-theme border border-theme p-3 text-sm sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt>ID</dt>
                  <dd className="break-all text-theme-muted">{account.id}</dd>
                </div>
                <div>
                  <dt>Создан</dt>
                  <dd>{displayDate.format(new Date(account.created_at))}</dd>
                </div>
                <div>
                  <dt>Обновлён</dt>
                  <dd>{displayDate.format(new Date(account.updated_at))}</dd>
                </div>
                <div>
                  <dt>Занято</dt>
                  <dd>{displayNumberOfBytes(account.storage_used)} байт</dd>
                </div>
                <div>
                  <dt>Публичных ссылок</dt>
                  <dd>{account.share_links_count}</dd>
                </div>
                <div>
                  <dt>Общих директорий</dt>
                  <dd>{account.shared_dirs_count}</dd>
                </div>
              </dl>
              <SimpleGrid cols={{ base: 1, xs: 2 }}>
                <TextInput
                  label={accountFields.username}
                  required
                  maxLength={50}
                  value={draft.username}
                  onChange={(e) => updateField('username', e.currentTarget.value)}
                />
                <TextInput
                  label={accountFields.email}
                  required
                  type="email"
                  maxLength={255}
                  value={draft.email}
                  onChange={(e) => updateField('email', e.currentTarget.value)}
                />
                <TextInput
                  label={accountFields.first_name}
                  maxLength={50}
                  value={draft.first_name ?? ''}
                  onChange={(e) => updateField('first_name', e.currentTarget.value)}
                />
                <TextInput
                  label={accountFields.second_name}
                  maxLength={50}
                  value={draft.second_name ?? ''}
                  onChange={(e) => updateField('second_name', e.currentTarget.value)}
                />
                <Select
                  label={accountFields.role}
                  data={roles}
                  value={draft.role}
                  onChange={(role) => role && updateField('role', role as AccountRole)}
                  allowDeselect={false}
                />
                <TextInput
                  label={accountFields.storage_quota}
                  required
                  inputMode="numeric"
                  value={draft.storage_quota}
                  onChange={(e) => updateField('storage_quota', e.currentTarget.value)}
                />
                <TextInput
                  label={accountFields.share_links_quota}
                  required
                  type="number"
                  min={0}
                  max={2147483647}
                  value={Number.isNaN(draft.share_links_quota) ? '' : draft.share_links_quota}
                  onChange={(e) => updateField('share_links_quota', e.currentTarget.valueAsNumber)}
                />
                <TextInput
                  label={accountFields.shared_dirs_quota}
                  required
                  type="number"
                  min={0}
                  max={2147483647}
                  value={Number.isNaN(draft.shared_dirs_quota) ? '' : draft.shared_dirs_quota}
                  onChange={(e) => updateField('shared_dirs_quota', e.currentTarget.valueAsNumber)}
                />
              </SimpleGrid>
              <Switch
                label={accountFields.activated}
                checked={draft.activated}
                onChange={(e) => updateField('activated', e.currentTarget.checked)}
              />
              {error && (
                <Alert color="red" role="alert">
                  {error}
                </Alert>
              )}
              <Group justify="flex-end">
                <Button variant="subtle" type="button" onClick={onBrowse}>
                  Открыть файлы
                </Button>
                <Button variant="default" onClick={onClose}>
                  Отмена
                </Button>
                <Button type="submit" disabled={fields.length === 0}>
                  Проверить изменения
                </Button>
              </Group>
            </Stack>
          </form>
        </>
      )}
    </Modal>
  );
}

function displayNumberOfBytes(value: string) {
  return BigInt(value).toLocaleString('ru-RU');
}

export function AdminAccounts({ onBrowse }: { onBrowse: (account: Account) => void }) {
  const [input, setInput] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [sort, setSort] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState<{
    account: Account;
    trigger: HTMLButtonElement;
    x: number;
    y: number;
  }>();
  const [selected, setSelected] = useState<Account>();
  const [notice, setNotice] = useState('');
  const query = new URLSearchParams({
    role,
    active,
    sort,
    q: search,
    page: String(page),
  }).toString();
  const { data, error, reload } = useAdminQuery<Page<Account>>('/users', query);

  return (
    <Stack>
      <Title order={2} size="h4">
        Пользователи
      </Title>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(input.trim());
          setPage(1);
        }}
      >
        <Group align="flex-end" gap="xs">
          <TextInput
            className="w-full sm:min-w-0 sm:flex-1"
            label="Поиск по логину, email или ID"
            value={input}
            onChange={(event) => setInput(event.currentTarget.value)}
          />
          <Button type="submit">Найти</Button>
          <Button
            variant="default"
            onClick={() => {
              setInput('');
              setSearch('');
              setRole('');
              setActive('');
              setSort('');
              setPage(1);
              reload();
            }}
          >
            Сбросить
          </Button>
        </Group>
        <Group mt="sm" gap="xs">
          <select
            aria-label="Фильтр по роли"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Все роли</option>
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Активация"
            value={active}
            onChange={(e) => {
              setActive(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Все аккаунты</option>
            <option value="true">Активированы</option>
            <option value="false">Не активированы</option>
          </select>
          <select
            aria-label="Сортировка пользователей"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="">По логину</option>
            <option value="date">Сначала новые</option>
            <option value="size">По занятому месту</option>
          </select>
        </Group>
      </form>
      {notice && (
        <Text role="status" size="sm" c="teal">
          {notice}
        </Text>
      )}
      {!data ? (
        <QueryStatus error={error} retry={reload} />
      ) : (
        <>
          {data.items.length === 0 ? (
            <Text c="dimmed">Пользователи не найдены</Text>
          ) : (
            <div className="min-w-0">
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Аккаунт</Table.Th>
                    <Table.Th className="hidden md:table-cell">Роль</Table.Th>
                    <Table.Th className="hidden lg:table-cell">Занято</Table.Th>
                    <Table.Th>Действия</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.items.map((account) => (
                    <Table.Tr key={account.id}>
                      <Table.Td>
                        <Avatar
                          username={account.username}
                          className="float-left mr-3 hidden size-10 sm:flex"
                        />
                        <button
                          className="block break-all text-left text-sm font-semibold hover:underline"
                          aria-label={`Карточка ${account.username}`}
                          onClick={() => {
                            setNotice('');
                            setSelected(account);
                          }}
                        >
                          {account.username}
                        </button>
                        <Text size="xs" c="dimmed" className="break-all">
                          {account.email}
                        </Text>
                        <Text size="xs" c="dimmed" className="md:hidden">
                          {roleLabels[account.effective_role ?? account.role]}
                          {!account.activated && ' · Не активирован'}
                        </Text>
                      </Table.Td>
                      <Table.Td className="hidden md:table-cell">
                        <Badge variant="light" color={account.role === 'admin' ? 'blue' : 'gray'}>
                          {roleLabels[account.effective_role ?? account.role]}
                        </Badge>
                        {!account.activated && (
                          <Text size="xs" mt={4} c="dimmed">
                            Не активирован
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td className="hidden whitespace-nowrap lg:table-cell">
                        {formatFileSize(Number(account.storage_used))}{' '}
                        <small className="text-theme-secondary">
                          из{' '}
                          {formatFileSize(Number(account.effective_quota ?? account.storage_quota))}
                        </small>
                        <progress
                          className="mt-1 block h-1.5 w-32 accent-brand"
                          aria-label="Использование квоты"
                          value={Number(account.storage_used)}
                          max={Number(account.effective_quota ?? account.storage_quota) || 1}
                        />
                      </Table.Td>
                      <Table.Td>
                        <button
                          className="rounded-theme p-2 text-theme-secondary hover:bg-theme-hover"
                          aria-label={`Действия ${account.username}`}
                          aria-haspopup="menu"
                          aria-expanded={menu?.account.id === account.id}
                          onClick={(e) => {
                            const trigger = e.currentTarget;
                            const rect = trigger.getBoundingClientRect();
                            setMenu(
                              menu?.account.id === account.id
                                ? undefined
                                : { account, trigger, x: rect.right - 224, y: rect.bottom },
                            );
                          }}
                        >
                          <Ellipsis size={20} />
                        </button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          )}
          <PageControls page={page} hasMore={data.has_more} setPage={setPage} showSinglePage />
        </>
      )}
      {menu && (
        <ContextMenu
          isOpen
          position={menu}
          trigger={menu.trigger}
          onClose={() => setMenu(undefined)}
        >
          {[
            { icon: UserRound, label: 'Карточка', action: setSelected },
            { icon: FolderOpen, label: 'Файлы', action: onBrowse },
          ].map(({ icon: Icon, label, action }) => (
            <button
              key={label}
              role="menuitem"
              className="flex w-full items-center gap-3 px-4 py-3.5 text-base text-theme-secondary hover:bg-theme-hover sm:px-3 sm:py-2 sm:text-sm"
              onClick={() => {
                setMenu(undefined);
                setNotice('');
                action(menu.account);
              }}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </ContextMenu>
      )}
      {selected && (
        <AccountEditor
          account={selected}
          onBrowse={() => {
            setSelected(undefined);
            onBrowse(selected);
          }}
          onClose={() => {
            setSelected(undefined);
            reload();
          }}
          onSaved={() => {
            setSelected(undefined);
            setNotice('Изменения сохранены');
            reload();
          }}
        />
      )}
    </Stack>
  );
}
