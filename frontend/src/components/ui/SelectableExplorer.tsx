import React, { useState } from 'react';
import { useExplorerSelection } from '../../hooks/useExplorerSelection';
import { useToastStore } from '../../hooks/useToast';
import { ExplorerActions, type MenuPoint } from './ExplorerActions';
import { ExplorerSelectionItem } from './ExplorerSelectionItem';
import { ExplorerSurface } from './ExplorerSurface';
import { ConfirmModal } from './ConfirmModal';
import type { ViewMode } from './ViewToggle';

export type SelectionOperation = {
  label: string;
  run: (keys: string[]) => Promise<string[] | void>;
  confirm?: string;
};

export function SelectableExplorer({
  keys,
  operations,
  children,
}: {
  keys: string[];
  operations: SelectionOperation[];
  children: (
    wrap: (id: string, name: string, mode: ViewMode, content: React.ReactNode) => React.ReactNode,
  ) => React.ReactNode;
}) {
  const selection = useExplorerSelection('', keys);
  const selected = keys.filter((key) => selection.selected.has(key));
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<MenuPoint>();
  const [confirm, setConfirm] = useState<SelectionOperation>();
  const showToast = useToastStore((state) => state.showToast);

  async function run(operation: SelectionOperation) {
    if (busy) return;
    setBusy(true);
    try {
      const completed = await operation.run(selected);
      if (completed) {
        selection.setSelected(
          (previous) => new Set([...previous].filter((key) => !completed.includes(key))),
        );
        const failed = selected.length - completed.length;
        showToast(
          `Обработано: ${completed.length}${failed ? `. Не удалось: ${failed}` : ''}`,
          failed ? 'error' : 'success',
        );
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось выполнить действие', 'error');
    } finally {
      setBusy(false);
      setConfirm(undefined);
    }
  }

  return (
    <ExplorerSurface
      disabled={busy || !!confirm}
      hasSelection={!!selected.length}
      onSelect={selection.select}
      onClear={selection.clear}
      onSelectAll={() => selection.replace(keys)}
      onSelectBox={selection.replace}
      onSelectionMenu={(x, y) => setMenu({ x, y })}
    >
      <div data-explorer-background className="flex flex-1 flex-col gap-3">
        <ExplorerActions
          count={selected.length}
          total={keys.length}
          busy={busy}
          menu={menu}
          closeMenu={() => setMenu(undefined)}
          onClear={selection.clear}
          onToggleAll={() =>
            selected.length === keys.length ? selection.clear() : selection.replace(keys)
          }
          actions={operations.map((operation) => ({
            label: operation.label,
            danger: !!operation.confirm,
            run: () => (operation.confirm ? setConfirm(operation) : void run(operation)),
          }))}
        />
        {children((id, name, viewMode, content) => (
          <ExplorerSelectionItem
            key={id}
            itemKey={id}
            name={name}
            viewMode={viewMode}
            selected={selection.selected.has(id)}
            active={!!selected.length}
            disabled={busy}
            onToggle={() => selection.select(id, false, true)}
          >
            {content}
          </ExplorerSelectionItem>
        ))}
      </div>
      {confirm && (
        <ConfirmModal
          isOpen
          title={confirm.confirm}
          description={`Выбрано: ${selected.length}`}
          isConfirming={busy}
          onClose={() => {
            if (!busy) setConfirm(undefined);
          }}
          confirmLabel={confirm.label}
          onConfirm={() => void run(confirm)}
        />
      )}
    </ExplorerSurface>
  );
}

export async function runSelection<T>(
  items: T[],
  key: (item: T) => string,
  operation: (item: T) => Promise<unknown>,
) {
  const completed: string[] = [];
  for (const item of items) {
    try {
      await operation(item);
      completed.push(key(item));
    } catch {
      continue;
    }
  }
  return completed;
}
