import { create } from 'zustand';

import type { Directory } from '../api/directories';
interface DragDropState {
  purpose?: Directory['purpose'];
  targetDirectoryId: string | null;
  onUploadComplete?: (() => void) | null;
  setTargetDirectoryId: (id: string | null, purpose?: Directory['purpose']) => void;
  setOnUploadComplete: (callback: (() => void) | null) => void;
  triggerUploadComplete: () => void;
}

export const useDragDropStore = create<DragDropState>((set, get) => ({
  targetDirectoryId: null,
  onUploadComplete: null,
  setTargetDirectoryId: (id, purpose) => set({ targetDirectoryId: id, purpose }),
  setOnUploadComplete: (callback) => set({ onUploadComplete: callback }),
  triggerUploadComplete: () => {
    const { onUploadComplete } = get();
    if (onUploadComplete) {
      onUploadComplete();
    }
  },
}));
