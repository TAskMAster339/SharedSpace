import { restoreDirectory, softDeleteDirectory, updateDirectory } from '../api/directories';
import { moveFile, restoreFile, softDeleteFile } from '../api/files';

export type ExplorerEntry = {
  id: string;
  name: string;
  kind: 'file' | 'directory';
  size?: number;
  url?: string;
};

export const explorerKey = (item: ExplorerEntry) => item.kind + ':' + item.id;

export function getExplorerDragGroup(
  dragged: Pick<ExplorerEntry, 'kind' | 'id'>,
  selected: ExplorerEntry[],
) {
  return selected.length > 1 &&
    selected.some((item) => item.kind === dragged.kind && item.id === dragged.id)
    ? selected
    : [];
}

type BatchAction = { kind: 'move'; destination: string } | { kind: 'trash' } | { kind: 'restore' };

export async function collectExplorerBatch(
  entries: ExplorerEntry[],
  operation: (entry: ExplorerEntry) => Promise<unknown>,
) {
  const succeeded = new Set<string>();
  const errors = new Map<string, number>();
  for (const item of entries) {
    try {
      await operation(item);
      succeeded.add(explorerKey(item));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось выполнить действие';
      errors.set(message, (errors.get(message) ?? 0) + 1);
    }
  }
  return { succeeded, errors };
}

export function describeExplorerBatch(
  label: string,
  { succeeded, errors }: Awaited<ReturnType<typeof collectExplorerBatch>>,
) {
  const failed = [...errors.values()].reduce((total, count) => total + count, 0);
  const reasons = [...errors.keys()].slice(0, 3).join('; ');
  return `${label}: ${succeeded.size}${failed ? `. Не удалось: ${failed}. ${reasons}` : ''}`;
}

export function runExplorerBatch(token: string, entries: ExplorerEntry[], action: BatchAction) {
  return collectExplorerBatch(entries, (item) => {
    if (action.kind === 'move') {
      return item.kind === 'file'
        ? moveFile(token, item.id, action.destination)
        : updateDirectory(token, item.id, { parent_id: action.destination });
    }
    if (action.kind === 'restore') {
      return item.kind === 'file' ? restoreFile(token, item.id) : restoreDirectory(token, item.id);
    }
    return item.kind === 'file'
      ? softDeleteFile(token, item.id)
      : softDeleteDirectory(token, item.id);
  });
}
