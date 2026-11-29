import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  MantineProvider,
  Stack,
  Tabs,
  Title,
  type CSSVariablesResolver,
} from '@mantine/core';
import '@mantine/core/styles/baseline.layer.css';
import '@mantine/core/styles/default-css-variables.layer.css';
import '@mantine/core/styles/global.layer.css';
import '@mantine/core/styles/UnstyledButton.css';
import '@mantine/core/styles/Paper.css';
import '@mantine/core/styles/Group.css';
import '@mantine/core/styles/Stack.css';
import '@mantine/core/styles/SimpleGrid.css';
import '@mantine/core/styles/Text.css';
import '@mantine/core/styles/Title.css';
import '@mantine/core/styles/Button.css';
import '@mantine/core/styles/CloseButton.css';
import '@mantine/core/styles/Loader.css';
import '@mantine/core/styles/Card.css';
import '@mantine/core/styles/Badge.css';
import '@mantine/core/styles/Alert.css';
import '@mantine/core/styles/Input.css';
import '@mantine/core/styles/InlineInput.css';
import '@mantine/core/styles/Switch.css';
import '@mantine/core/styles/Overlay.css';
import '@mantine/core/styles/ModalBase.css';
import '@mantine/core/styles/Modal.css';
import '@mantine/core/styles/ScrollArea.css';
import '@mantine/core/styles/Table.css';
import '@mantine/core/styles/Popover.css';
import '@mantine/core/styles/Combobox.css';
import '@mantine/core/styles/Progress.css';
import '@mantine/core/styles/Tabs.css';
import { Shield } from 'lucide-react';
import { Account } from '../../api/admin';
import { ApiError } from '../../api/client';
import { useRootTheme } from '../../hooks/useTheme';
import { AdminAccounts } from './AdminAccounts';
import { AdminAudit } from './AdminAudit';
import { AdminFiles } from './AdminFiles';
import { AdminOverview } from './AdminOverview';
import { QueryStatus, useAdminQuery } from './shared';

const adminThemeVariables: CSSVariablesResolver = () => ({
  variables: {
    '--mantine-radius-default': 'var(--radius)',
    '--mantine-primary-color-filled': 'var(--brand)',
    '--mantine-primary-color-filled-hover': 'var(--brand-hover)',
    '--mantine-primary-color-light': 'var(--brand-light)',
    '--mantine-primary-color-light-color': 'var(--brand)',
  },
  light: {
    '--mantine-color-body': 'var(--bg-secondary)',
    '--mantine-color-text': 'var(--text-primary)',
    '--mantine-color-dimmed': 'var(--text-secondary)',
    '--mantine-color-default': 'var(--bg-secondary)',
    '--mantine-color-default-hover': 'var(--bg-hover)',
    '--mantine-color-default-border': 'var(--border)',
    '--mantine-color-default-color': 'var(--text-primary)',
    '--mantine-color-placeholder': 'var(--text-secondary)',
    '--mantine-color-gray-0': 'var(--bg-tertiary)',
    '--mantine-color-gray-1': 'var(--bg-hover)',
    '--mantine-color-gray-2': 'var(--border)',
    '--mantine-color-gray-3': 'var(--border)',
    '--mantine-color-gray-4': 'var(--border-hover)',
  },
  dark: {
    '--mantine-color-body': 'var(--bg-secondary)',
    '--mantine-color-text': 'var(--text-primary)',
    '--mantine-color-dimmed': 'var(--text-secondary)',
    '--mantine-color-default': 'var(--bg-secondary)',
    '--mantine-color-default-hover': 'var(--bg-hover)',
    '--mantine-color-default-border': 'var(--border)',
    '--mantine-color-default-color': 'var(--text-primary)',
    '--mantine-color-placeholder': 'var(--text-secondary)',
    '--mantine-color-dark-0': 'var(--text-primary)',
    '--mantine-color-dark-1': 'var(--text-secondary)',
    '--mantine-color-dark-3': 'var(--border-hover)',
    '--mantine-color-dark-4': 'var(--border)',
    '--mantine-color-dark-5': 'var(--bg-hover)',
    '--mantine-color-dark-6': 'var(--bg-tertiary)',
    '--mantine-color-dark-7': 'var(--bg-secondary)',
  },
});

export default function AdminPage() {
  const theme = useRootTheme();
  const { data, error, reload } = useAdminQuery<null>('/session');
  const [owner, setOwner] = useState<Account>();
  return (
    <MantineProvider
      forceColorScheme={theme}
      cssVariablesResolver={adminThemeVariables}
      theme={{ fontFamily: 'inherit', defaultRadius: 'md' }}
    >
      <Stack gap="lg">
        <header className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-theme bg-brand-light text-brand">
            <Shield size={22} aria-hidden="true" />
          </span>
          <Title order={1} size="h2" className="text-theme-primary">
            Администрирование
          </Title>
        </header>
        {error instanceof ApiError && error.status === 403 ? (
          <Alert color="red" title="Доступ к панели закрыт">
            <Button component={Link} to="/dashboard" variant="subtle" size="compact-sm">
              В хранилище
            </Button>
          </Alert>
        ) : data === undefined ? (
          <QueryStatus error={error} retry={reload} />
        ) : (
          <Tabs defaultValue="overview" keepMounted={false}>
            <Tabs.List>
              <Tabs.Tab value="overview">Сводка</Tabs.Tab>
              <Tabs.Tab value="accounts">Пользователи</Tabs.Tab>
              <Tabs.Tab value="audit">Журнал</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="overview" pt="lg">
              <AdminOverview />
            </Tabs.Panel>
            <Tabs.Panel value="accounts" pt="lg">
              <div hidden={!!owner}>
                <AdminAccounts onBrowse={setOwner} />
              </div>
              {owner && (
                <AdminFiles key={owner.id} account={owner} onBack={() => setOwner(undefined)} />
              )}
            </Tabs.Panel>
            <Tabs.Panel value="audit" pt="lg">
              <AdminAudit />
            </Tabs.Panel>
          </Tabs>
        )}
      </Stack>
    </MantineProvider>
  );
}
