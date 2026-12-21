/// <reference types="jest" />
import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MoveFileModal } from './MoveFileModal';
import { useAuthStore } from '../../store/authStore';
import { useDirectoryStore } from '../../store/directoryStore';
import { getDirectoryById, getDirectoryPath, getDirectoryContents } from '../../api/directories';
import { getSharedWithMeStats } from '../../api/sharing';
import { moveFile } from '../../api/files';

jest.mock('../../api/files');
jest.mock('../../api/directories');
jest.mock('../../api/sharing');

const props = {
  isOpen: true,
  fileId: 'file',
  fileName: 'notes.txt',
  currentDirectoryId: 'inside',
  onClose: jest.fn(),
  onMoveComplete: jest.fn(),
};
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

function pendingMove() {
  let complete!: () => void;
  const request = new Promise<void>((done) => {
    complete = done;
  });
  return { request, complete };
}

beforeEach(() => {
  jest.resetAllMocks();
  useAuthStore.setState({ accessToken: 'token' });
  useDirectoryStore.setState({ personalStorageId: 'root' });
  (getDirectoryById as jest.Mock).mockImplementation(async (_token, id) => ({
    id,
    type: id === 'root' ? 'root' : 'regular',
    permissions: { upload: id !== 'forbidden', delete: false },
  }));
  (getDirectoryPath as jest.Mock).mockImplementation(async (_token, id) => ({
    path: [
      {
        id,
        name: id,
        type: id === 'root' ? 'root' : 'regular',
        is_shared: id === 'shared' || id === 'child',
      },
    ],
  }));
  (getDirectoryContents as jest.Mock).mockImplementation(async (_token, id) => ({
    subdirectories: id === 'shared' ? [{ id: 'child', name: 'Маршруты' }] : [],
  }));
  (getSharedWithMeStats as jest.Mock).mockResolvedValue([
    { directory_id: 'shared', role: 'editor', name: 'Команда' },
    { directory_id: 'reader', role: 'viewer', name: 'Просмотр' },
    { directory_id: 'forbidden', role: 'admin', name: 'Доступ отозван' },
  ]);
});
test('navigates from nested personal folders and keeps the selected shared destination on rerender', async () => {
  const { request, complete } = pendingMove();
  jest.mocked(moveFile).mockReturnValueOnce(request);
  const view = render(<MoveFileModal {...props} />);
  await screen.findByText('inside');
  await click('Общие директории');
  await screen.findByText('Команда');
  expect(screen.queryByText('Просмотр')).not.toBeInTheDocument();
  await click('Команда');
  await click('Маршруты');
  await screen.findByText('child');
  view.rerender(<MoveFileModal {...props} onClose={() => undefined} />);
  expect(screen.getByText(/нет права переместить их обратно/)).toBeVisible();
  await click('Переместить сюда');
  expect(moveFile).toHaveBeenCalledWith('token', 'file', 'child', { renameOnConflict: true });
  expect(screen.getByText('Перемещение…')).toBeDisabled();
  await act(async () => complete());
  await waitFor(() =>
    expect(props.onMoveComplete).toHaveBeenCalledWith('file', 'notes.txt', 'inside'),
  );
});
test('moves a selection from a shared subfolder back to the personal root', async () => {
  const { request, complete } = pendingMove();
  const move = jest.fn().mockReturnValue(request);
  render(
    <MoveFileModal
      {...props}
      currentDirectoryId="child"
      batch={{ count: 2, hasFiles: true, folderIds: [], move }}
    />,
  );
  await screen.findByText('child');
  await click('Личное хранилище');
  await click('Переместить сюда');
  expect(move).toHaveBeenCalledWith('root');
  await act(async () => complete());
  expect(props.onClose).toHaveBeenCalledTimes(1);
});
test('does not use a previous destination on error and checks current permissions after retry', async () => {
  (getSharedWithMeStats as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  render(<MoveFileModal {...props} />);
  await screen.findByText('inside');
  await click('Общие директории');
  await screen.findByRole('alert');
  expect(screen.getByText('Выберите папку')).toBeDisabled();
  await click('Повторить');
  await click('Доступ отозван');
  expect(await screen.findByText('Папка недоступна')).toBeDisabled();
  expect(moveFile).not.toHaveBeenCalled();
});
