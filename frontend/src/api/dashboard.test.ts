import { rememberOpenedFile, recentlyOpened } from './dashboard';
import { getFileMetadata } from './files';

jest.mock('./files', () => ({ getFileMetadata: jest.fn() }));

test('opens are unique, ordered per account, bounded and checked for access', async () => {
  localStorage.clear();
  const ids = Array.from({ length: 8 }, (_, i) => '12345678-1234-1234-1234-123456789ab' + i);
  for (const id of ids) rememberOpenedFile('alice', id);
  rememberOpenedFile('alice', ids[3]);
  rememberOpenedFile('bob', ids[0]);
  (getFileMetadata as jest.Mock).mockImplementation(async (_, id) => {
    if (id === ids[6]) throw new Error('forbidden');
    return { id };
  });
  const read = async (user: string) =>
    (await recentlyOpened('token', user, new AbortController().signal)).map((f) => f.id);
  expect(await read('alice')).toEqual([3, 7, 5, 4, 2].map((i) => ids[i]));
  expect(await read('bob')).toEqual([ids[0]]);
  localStorage.setItem('opened-files:alice', '{');
  expect(await read('alice')).toEqual([]);
});
