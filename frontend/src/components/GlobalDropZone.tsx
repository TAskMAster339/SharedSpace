import { useToastStore } from '../hooks/useToast';
import { filterMediaFiles } from '../utils/mediaUpload';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDirectoryStore } from '../store/directoryStore';
import { useDragDropStore } from '../store/dragDropStore';
import { useUploadStore } from '../store/uploadStore';
import { cn } from '../utils/cn';

import { hasFiles, droppedFiles } from '../utils/droppedFiles';
interface GlobalDropZoneProps {
  children: React.ReactNode;
}

export const GlobalDropZone: React.FC<GlobalDropZoneProps> = ({ children }) => {
  const location = useLocation();
  const accessToken = useAuthStore((state) => state.accessToken);
  const { personalStorageId } = useDirectoryStore();
  const { targetDirectoryId } = useDragDropStore();
  const addTasks = useUploadStore((s) => s.addTasks);

  const [isDragging, setIsDragging] = useState(false);
  const depth = useRef(0);
  const reset = useCallback(() => {
    depth.current = 0;
    setIsDragging(false);
  }, []);
  const handleDragEnter = useCallback((e: DragEvent) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    depth.current++;
    setIsDragging(true);
  }, []);
  const handleDragOver = useCallback((e: DragEvent) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    setIsDragging(true);
  }, []);
  const handleDragLeave = useCallback(() => {
    depth.current = Math.max(0, depth.current - 1);
    if (!depth.current) setIsDragging(false);
  }, []);
  const handleDrop = useCallback(
    (e: DragEvent) => {
      const transfer = e.dataTransfer;
      if (!transfer || !hasFiles(transfer)) return;
      e.preventDefault();
      if (!accessToken) return;
      const files = droppedFiles(transfer);
      if (!files.length) {
        useToastStore
          .getState()
          .showToast('Браузер не передал файлы. Выберите их через «Загрузить».', 'error');
        return;
      }
      const pathId = location.pathname.match(/^\/directories\/([^/]+)/)?.[1];
      const targetDirId =
        pathId && pathId !== 'personal' ? pathId : targetDirectoryId || personalStorageId;
      if (!targetDirId || targetDirId === 'personal') {
        useToastStore.getState().showToast('Папка ещё загружается. Попробуйте снова.', 'error');
        return;
      }
      const isOnFavorites = location.pathname === '/favorites';
      const target = useDragDropStore.getState();
      const allowed = filterMediaFiles(
        files,
        target.targetDirectoryId === targetDirId ? target.purpose : undefined,
      );
      if (allowed.length) addTasks(allowed, targetDirId, { toFavorites: isOnFavorites });
    },
    [accessToken, targetDirectoryId, personalStorageId, location.pathname, addTasks],
  );

  useEffect(() => {
    document.addEventListener('dragenter', handleDragEnter);
    document.addEventListener('dragover', handleDragOver);
    document.addEventListener('dragleave', handleDragLeave);
    document.addEventListener('drop', reset, true);
    document.addEventListener('drop', handleDrop);
    window.addEventListener('blur', reset);
    document.addEventListener('dragend', reset);

    return () => {
      document.removeEventListener('dragenter', handleDragEnter);
      document.removeEventListener('dragover', handleDragOver);
      document.removeEventListener('dragleave', handleDragLeave);
      document.removeEventListener('drop', reset, true);
      document.removeEventListener('drop', handleDrop);
      window.removeEventListener('blur', reset);
      document.removeEventListener('dragend', reset);
    };
  }, [handleDragEnter, handleDragOver, handleDragLeave, handleDrop, reset]);

  return (
    <div className="relative w-full h-full flex flex-col">
      {children}

      {isDragging && (
        <div
          className={cn(
            'pointer-events-none fixed inset-0 z-[100] flex items-center justify-center',
            'bg-theme-primary/80 backdrop-blur-[2px]',
            'transition-opacity duration-200 opacity-100',
          )}
        >
          <div
            className={cn(
              'w-[420px] max-w-[90vw] p-12 rounded-theme text-center',
              'border-2 border-dashed border-brand',
              'bg-theme-secondary shadow-theme-dropdown',
            )}
          >
            <div className="w-20 h-20 mx-auto mb-4 rounded-theme bg-brand-light flex items-center justify-center">
              <Upload size={36} className="text-brand" />
            </div>
            <p className="text-lg font-semibold text-theme-primary">Отпустите файлы для загрузки</p>
            <p className="text-sm text-theme-muted mt-1">Загрузка начнётся сразу после этого</p>
          </div>
        </div>
      )}
    </div>
  );
};
