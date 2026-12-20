import React from 'react';
import { render, screen } from '@testing-library/react';
import { positionAt, SessionBanner, togetherAction } from './Together';
import { media } from '../api/media';
jest.mock('../api/media', () => ({ media: jest.fn() }));
test('late join follows the server clock while pause freezes playback', () => {
  const r = { Position: 40, Updated: 5000, Playing: true };
  expect(positionAt(r, 7500)).toBe(42.5);
  expect(positionAt({ ...r, Playing: false }, 7500)).toBe(40);
  expect(positionAt(r, 4900)).toBe(40);
});
test('folder shows the current session without an invitation', async () => {
  (media as jest.Mock).mockResolvedValue({
    Files: [{ ID: 'f', Name: 'Песня' }],
    Room: { ID: 'r', Audio: true, File: 'f', Joined: { a: 1 } },
  });
  render(<SessionBanner directory="d" />);
  expect(await screen.findByText('Песня')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Присоединиться' })).toBeTruthy();
  expect(togetherAction('d', 'f', true).label).toBe('Слушать вместе');
  expect(togetherAction('d', 'v', false).label).toBe('Смотреть вместе');
});
