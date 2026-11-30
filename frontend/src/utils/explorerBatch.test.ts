import { softDeleteDirectory, updateDirectory } from '../api/directories';
import { moveFile, softDeleteFile } from '../api/files';
import { getExplorerDragGroup, runExplorerBatch, type ExplorerEntry } from './explorerBatch';

jest.mock('../api/directories', () => ({
  softDeleteDirectory: jest.fn(),
  updateDirectory: jest.fn(),
}));
jest.mock('../api/files', () => ({
  moveFile: jest.fn(),
  softDeleteFile: jest.fn(),
}));

const entries: ExplorerEntry[] = [
  { id: 'same-id', name: 'Folder', kind: 'directory' },
  { id: 'same-id', name: 'File.txt', kind: 'file' },
  { id: 'last-file', name: 'Other.txt', kind: 'file' },
];

test('moves files and folders to the same destination and continues past a conflict', async () => {
  jest.mocked(updateDirectory).mockRejectedValueOnce(new Error('Conflict'));

  const result = await runExplorerBatch('token', entries, { kind: 'move', destination: 'target' });

  expect(updateDirectory).toHaveBeenCalledWith('token', 'same-id', { parent_id: 'target' });
  expect(moveFile).toHaveBeenCalledWith('token', 'same-id', 'target');
  expect(moveFile).toHaveBeenCalledWith('token', 'last-file', 'target');
  expect([...result]).toEqual(['file:same-id', 'file:last-file']);
});

test('uses the trash endpoints and reports the entries that succeeded', async () => {
  jest.mocked(softDeleteFile).mockRejectedValueOnce(new Error('Forbidden'));

  const result = await runExplorerBatch('token', entries, { kind: 'trash' });

  expect(softDeleteDirectory).toHaveBeenCalledWith('token', 'same-id');
  expect(softDeleteFile).toHaveBeenCalledWith('token', 'last-file');
  expect([...result]).toEqual(['directory:same-id', 'file:last-file']);
});

test('dragging a selected file moves the whole selection to the drop target', async () => {
  const group = getExplorerDragGroup({ kind: 'file', id: 'same-id' }, entries);
  const result = await runExplorerBatch('token', group, {
    kind: 'move',
    destination: 'drop-target',
  });

  expect(updateDirectory).toHaveBeenCalledWith('token', 'same-id', { parent_id: 'drop-target' });
  expect(moveFile).toHaveBeenCalledWith('token', 'same-id', 'drop-target');
  expect(moveFile).toHaveBeenCalledWith('token', 'last-file', 'drop-target');
  expect([...result]).toEqual(['directory:same-id', 'file:same-id', 'file:last-file']);
});

test('dragging an unselected file does not move the selection', () => {
  expect(getExplorerDragGroup({ kind: 'file', id: 'same-id' }, [entries[0], entries[2]])).toEqual(
    [],
  );
});
