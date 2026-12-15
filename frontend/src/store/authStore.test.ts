import { useAuthStore } from './authStore';
import { useDirectoryStore } from './directoryStore';
import { verifyEmail, refresh } from '../api/auth';
import { getMe } from '../api/users';
import { getRootDirectoryContents } from '../api/directories';
jest.mock('../api/auth');
jest.mock('../api/users');
jest.mock('../api/directories');
test('verification loads the root and media links using the activated session', async () => {
  useAuthStore.setState({
    accessToken: 'old',
    user: { id: 'user' } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
    isActivated: false,
  });
  (verifyEmail as jest.Mock).mockResolvedValue({ user_id: 'user' });
  (refresh as jest.Mock).mockResolvedValue({
    tokens: { access_token: 'fresh', refresh_token: 'updated', refresh_expires_in: 300 },
  });
  (getMe as jest.Mock).mockResolvedValue({ id: 'user', activated: true });
  (getRootDirectoryContents as jest.Mock).mockResolvedValue({
    id: 'root',
    subdirectories: [{ id: 'video', is_video_root: true }],
  });
  await useAuthStore.getState().verifyEmailAndRefresh('verification');
  expect(getRootDirectoryContents).toHaveBeenCalledWith('fresh');
  expect(useAuthStore.getState().isActivated).toBe(true);
  expect(useDirectoryStore.getState()).toMatchObject({
    personalStorageId: 'root',
    videoDirectoryId: 'video',
    isLoading: false,
  });
});
