import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, MantineProvider, Stack, Tabs, Title } from '@mantine/core';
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
import { Account } from '../../api/admin';
import { ApiError } from '../../api/client';
import { useRootTheme } from '../../hooks/useTheme';
import { AdminAccounts } from './AdminAccounts';
import { AdminAudit } from './AdminAudit';
import { AdminFiles } from './AdminFiles';
import { AdminOverview } from './AdminOverview';
import { QueryStatus, useAdminQuery } from './shared';

export default function AdminPage() {
  const theme = useRootTheme();
  const { data, error, reload } = useAdminQuery<null>('/session');
  const [owner, setOwner] = useState<Account>();
  return (
    <MantineProvider
      forceColorScheme={theme}
      theme={{ fontFamily: 'inherit', defaultRadius: 'md' }}
    >
      <Stack gap="lg">
        <Title order={1} size="h2">
          Администрирование
        </Title>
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
              {owner ? (
                <AdminFiles key={owner.id} account={owner} onBack={() => setOwner(undefined)} />
              ) : (
                <AdminAccounts onBrowse={setOwner} />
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
