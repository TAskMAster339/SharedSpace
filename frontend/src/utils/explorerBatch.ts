import { softDeleteDirectory, updateDirectory } from '../api/directories';
import { moveFile, softDeleteFile } from '../api/files';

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

type BatchAction = { kind: 'move'; destination: string } | { kind: 'trash' };

export async function runExplorerBatch(
  token: string,
  entries: ExplorerEntry[],
  action: BatchAction,
): Promise<Set<string>> {
  const succeeded = new Set<string>();
  for (const item of entries) {
    try {
      if (action.kind === 'move') {
        if (item.kind === 'file') await moveFile(token, item.id, action.destination);
        else await updateDirectory(token, item.id, { parent_id: action.destination });
      } else if (item.kind === 'file') {
        await softDeleteFile(token, item.id);
      } else {
        await softDeleteDirectory(token, item.id);
      }
      succeeded.add(explorerKey(item));
    } catch {
      continue;
    }
  }
  return succeeded;
}
