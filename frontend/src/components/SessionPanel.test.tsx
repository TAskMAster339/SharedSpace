import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { SessionPanel, PlaybackChoicePanel } from './SessionPanel';
import type { View } from './Together';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
});
const view: View = {
  Folder: 'Общая папка',
  Now: 0,
  Files: [
    ...['song', 'next'].map((ID) => ({ ID, Name: ID + '.mp3', Audio: true })),
    { ID: 'movie', Name: 'Movie.webm', Audio: false },
  ],
  Members: ['alice', 'bob', 'eve'].map((ID) => ({ ID, Name: ID, Online: true })),
  Room: {
    ID: 'session',
    Host: 'alice',
    File: 'song',
    Audio: true,
    Playing: true,
    Control: false,
    Position: 0,
    Updated: 0,
    Revision: 7,
    Joined: { alice: 1, bob: 1 },
  },
};
function openPanel(user = 'alice') {
  const send = jest.fn().mockResolvedValue(true);
  render(
    <SessionPanel
      user={user}
      view={view}
      position={0}
      joined
      busy={false}
      send={send}
      onClose={jest.fn()}
      onReturn={jest.fn()}
    />,
  );
  return send;
}
test('host must confirm ending the session and can cancel safely', () => {
  const send = openPanel();
  fireEvent.click(screen.getByText('Завершить сеанс'));
  expect(screen.getByText('Отмена')).toHaveFocus();
  fireEvent.click(screen.getByText('Отмена'));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Завершить сеанс'));
  fireEvent.click(screen.getByText('Завершить для всех'));
  expect(send).toHaveBeenCalledWith('end');
});
test('listener can leave without host or queue controls', () => {
  const send = openPanel('bob');
  expect(screen.getByText('Слушатель')).toBeVisible();
  expect(screen.queryByRole('switch')).toBeNull();
  expect(screen.queryByText('Пригласить')).toBeNull();
  expect(screen.queryByLabelText(/Очередь/)).toBeNull();
  fireEvent.click(screen.getByText('Покинуть сеанс'));
  expect(send).toHaveBeenCalledWith('leave');
});
test('queue uses the current revision and returns to members', async () => {
  const send = openPanel();
  fireEvent.click(screen.getByLabelText(/Очередь/));
  expect(screen.getByRole('button', { name: 'song.mp3' })).toBeDisabled();
  fireEvent.click(screen.getByText('next.mp3'));
  expect(send).toHaveBeenCalledWith('switch', {
    Playing: true,
    File: 'next',
    Revision: 7,
  });
  await screen.findByRole('switch');
});
test('invite only offers people outside the session', async () => {
  const send = openPanel();
  fireEvent.click(screen.getByText('Пригласить'));
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.click(screen.getByText('eve'));
  fireEvent.click(screen.getByText(/Отправить приглашения/));
  expect(send).toHaveBeenCalledWith('invite', expect.objectContaining({ Invite: ['eve'] }));
  await screen.findByText('Пригласить');
});
test('mixed queue filters and searches files without changing playback until selected', async () => {
  const send = openPanel();
  fireEvent.click(screen.getByLabelText(/Очередь/));
  fireEvent.click(screen.getByText('Видео'));
  expect(screen.queryByText('next.mp3')).toBeNull();
  fireEvent.change(screen.getByLabelText('Найти файл'), { target: { value: 'song' } });
  expect(screen.getByText('Файлы не найдены')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Найти файл'), { target: { value: 'movie' } });
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Movie.webm'));
  expect(send).toHaveBeenCalledWith('switch', { File: 'movie', Revision: 7, Playing: true });
  await screen.findByRole('switch');
});
test.each([true, false])('personal playback requires leaving the room, host %s', (host) => {
  const send = jest.fn();
  const personal = jest.fn();
  render(
    <PlaybackChoicePanel
      view={view}
      choice={{ file: 'movie', personal }}
      host={host}
      busy={false}
      send={send}
    />,
  );
  expect(!!screen.queryByText('Воспроизвести для всех')).toBe(host);
  if (host) fireEvent.click(screen.getByText('Воспроизвести лично…'));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByText(host ? 'Завершить и продолжить лично' : 'Выйти и воспроизвести лично'),
  );
  expect(send).toHaveBeenCalledWith(host ? 'end' : 'leave');
  expect(personal).not.toHaveBeenCalled();
});
