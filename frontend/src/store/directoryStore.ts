import { create } from 'zustand';
import { getRootDirectoryContents } from '../api/directories';

export type DirectorySection = 'personal' | 'shared' | null;
export type SortField = 'name' | 'updated_at' | 'created_at' | 'size';
export interface DirectorySortState {
  field: SortField | null;
  order: 'asc' | 'desc';
}

interface DirectoryState {
  personalStorageId: string;
  musicDirectoryId?: string;
  photoDirectoryId?: string;
  videoDirectoryId?: string;
  isLoading: boolean;
  // В каком разделе находится открытая директория: личное хранилище или общая.
  // Определить это по URL нельзя (обе — /directories/<id>), поэтому значение
  // выставляет DirectoryPage, а боковое меню использует его для подсветки.
  currentSection: DirectorySection;
  directorySorts: Record<string, DirectorySortState>;
  setDirectorySort: (directoryId: string, value: DirectorySortState) => void;
  setCurrentSection: (section: DirectorySection) => void;
  fetchPersonalStorageId: (accessToken: string) => Promise<void>;
  reset: () => void; // Добавляем метод сброса
}

export const useDirectoryStore = create<DirectoryState>((set) => ({
  personalStorageId: 'personal',
  isLoading: true,
  currentSection: null,
  directorySorts: {},
  setDirectorySort: (directoryId, value) =>
    set((state) => ({ directorySorts: { ...state.directorySorts, [directoryId]: value } })),

  setCurrentSection: (section) => set({ currentSection: section }),

  fetchPersonalStorageId: async (accessToken: string) => {
    try {
      const contents = await getRootDirectoryContents(accessToken);
      const rootId = contents.id;
      localStorage.setItem('rootDirectoryId', rootId);
      set({
        personalStorageId: rootId,
        musicDirectoryId: contents.subdirectories.find((directory) => directory.is_music_root)?.id,
        photoDirectoryId: contents.subdirectories.find((directory) => directory.is_photo_root)?.id,
        videoDirectoryId: contents.subdirectories.find((directory) => directory.is_video_root)?.id,
        isLoading: false,
      });
    } catch (error) {
      console.error('Failed to get root directory:', error);
      localStorage.removeItem('rootDirectoryId');
      set({
        personalStorageId: 'personal',
        musicDirectoryId: undefined,
        photoDirectoryId: undefined,
        videoDirectoryId: undefined,
        isLoading: false,
      });
    }
  },

  reset: () => {
    set({
      personalStorageId: 'personal',
      musicDirectoryId: undefined,
      photoDirectoryId: undefined,
      videoDirectoryId: undefined,
      isLoading: true,
      directorySorts: {},
    });
    localStorage.removeItem('rootDirectoryId');
  },
}));
