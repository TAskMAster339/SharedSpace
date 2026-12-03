import React, { useState } from 'react';
import { Button } from './Button';
import { useExplorerDesktop } from '../../hooks/useExplorerDesktop';
import { useExplorerSelection } from '../../hooks/useExplorerSelection';
import { useToastStore } from '../../hooks/useToast';
import { ExplorerActions, type ExplorerActionKind, type MenuPoint } from './ExplorerActions';
import { ExplorerSelectionItem } from './ExplorerSelectionItem';
import { ExplorerSurface } from './ExplorerSurface';
import { ConfirmModal } from './ConfirmModal';
import type { ViewMode } from './ViewToggle';

export type SelectionOperation = {
  kind: ExplorerActionKind;
  label: string;
  run: (keys: string[]) => Promise<string[] | void>;
  confirm?: string;
  disabled?: (keys: string[]) => boolean;
  undo?: (keys: string[]) => Promise<string[]>;
};

export function SelectableExplorer({
  keys,
  operations,
  toolbar,
  children,
}: {
  keys: string[];
  toolbar?: (selectAll: React.ReactNode) => React.ReactNode;
  operations: SelectionOperation[] | ((selected: string[]) => SelectionOperation[]);
  children: (
    wrap: (id: string, mode: ViewMode, content: React.ReactNode) => React.ReactNode,
  ) => React.ReactNode;
}) {
  const selection = useExplorerSelection('', keys);
  const desktop = useExplorerDesktop();
  const selected = keys.filter((key) => selection.selected.has(key));
  const availableOperations = typeof operations === 'function' ? operations(selected) : operations;
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<MenuPoint>();
  const [confirm, setConfirm] = useState<SelectionOperation>();
  const showToast = useToastStore((state) => state.showToast);

  async function run(operation: SelectionOperation) {
    if (busy || operation.disabled?.(selected)) return;
    setBusy(true);
    try {
      const completed = await operation.run(selected);
      if (completed) {
        selection.setSelected(
          (previous) => new Set([...previous].filter((key) => !completed.includes(key))),
        );
        const failed = selected.length - completed.length;
        const reverse = operation.undo;
        let undoing = false;
        const undo =
          reverse && completed.length
            ? async () => {
                if (undoing) return;
                undoing = true;
                try {
                  const restored = await reverse(completed);
                  const failed = completed.length - restored.length;
                  showToast(
                    `Отменено: ${restored.length}${failed ? `. Не удалось: ${failed}` : ''}`,
                    failed ? 'error' : 'success',
                  );
                } catch (error) {
                  showToast(
                    error instanceof Error ? error.message : 'Не удалось отменить действие',
                    'error',
                  );
                }
              }
            : undefined;
        showToast(
          `Обработано: ${completed.length}${failed ? `. Не удалось: ${failed}` : ''}`,
          failed ? 'error' : 'success',
          undo ? 'Отменить' : undefined,
          undo,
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
      selected={selection.selected}
      onSelect={selection.select}
      onClear={selection.clear}
      onSelectAll={() => selection.replace(keys)}
      onSelectBox={selection.replace}
      onSelectionMenu={(x, y) => setMenu({ x, y })}
    >
      <div data-explorer-background className="flex flex-1 flex-col gap-3">
        {toolbar?.(
          <Button
            variant="secondary"
            size="sm"
            className="min-h-10 shrink-0 border border-theme bg-theme-secondary hover:border-brand max-sm:px-2"
            style={{ visibility: selected.length >= (desktop ? 2 : 1) ? 'hidden' : 'visible' }}
            disabled={busy || !!confirm || !keys.length || selected.length === keys.length}
            onClick={() => selection.replace(keys)}
          >
            Выбрать всё
          </Button>,
        )}
        <ExplorerActions
          hideInactive={!!toolbar}
          count={selected.length}
          total={keys.length}
          busy={busy}
          menu={menu}
          closeMenu={() => setMenu(undefined)}
          onClear={selection.clear}
          onSelectAll={() => selection.replace(keys)}
          actions={availableOperations.map((operation) => ({
            kind: operation.kind,
            label: operation.label,
            danger: !!operation.confirm,
            disabled: operation.disabled?.(selected),
            run: () => (operation.confirm ? setConfirm(operation) : void run(operation)),
          }))}
        />
        {children((id, viewMode, content) => (
          <ExplorerSelectionItem
            key={id}
            itemKey={id}
            viewMode={viewMode}
            selected={selection.selected.has(id)}
            focused={selection.focused === id}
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
