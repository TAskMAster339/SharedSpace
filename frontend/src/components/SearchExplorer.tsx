import React, { useEffect, useRef, useState } from 'react';
import type { SearchItem, SearchKind } from '../api/search';
import { useAuthStore } from '../store/authStore';
import { useFavorites } from '../hooks/useFavorites';
import { addFavorite, removeFavorite } from '../api/favorites';
import { useFavoritesStore } from '../store/favoritesStore';
import { useToastStore } from '../hooks/useToast';
import { useOnFileConverted } from '../hooks/useFileConversion';
import { FileItem } from './ui/FileItem';
import { FolderItem } from './ui/FolderItem';
import { SelectableExplorer, runSelection, SelectionOperation } from './ui/SelectableExplorer';
import { RenameModal } from './ui/RenameModal';
import { MoveFileModal } from './ui/MoveFileModal';
import { ShareLinkModal } from './ui/ShareLinkModal';
import { ConvertModal } from './ui/ConvertModal';
import { ConfirmModal } from './ui/ConfirmModal';
import { formatFileSize, formatDate } from '../utils/format';
import { downloadExplorerArchive, saveExplorerDownload } from '../utils/explorerArchive';
import { ExplorerEntry, explorerKey, runExplorerBatch } from '../utils/explorerBatch';
import { getFileContentUrl, renameFile } from '../api/files';
import { renameDirectory } from '../api/directories';
import { resolveFileIconType } from '../utils/fileType';
import { isConvertSupported } from '../constants/convertFormats';

export type SearchObject = { kind: 'files' | 'directories'; item: SearchItem };
const entry = ({ kind, item }: SearchObject): ExplorerEntry => ({
  id: item.id,
  name: item.name,
  kind: kind === 'files' ? 'file' : 'directory',
  size: item.size,
});
const key = (object: SearchObject) => explorerKey(entry(object));
function allowed(object: SearchObject, action: 'rename' | 'move' | 'trash' | 'download' | 'share') {
  const permissions = object.item.permissions;
  if (action === 'download') return !!permissions?.download;
  if (action === 'share') return !!permissions?.create_link;
  if (object.item.is_system) return false;
  if (action === 'rename') return !!permissions?.rename;
  if (action === 'trash' && object.kind === 'directories' && object.item.is_shared) return false;
  return !!permissions?.delete;
}

export function SearchExplorer({
  items,
  onRefresh,
  children,
}: {
  items: SearchObject[];
  onRefresh: () => void;
  children: (render: (item: SearchItem, kind: SearchKind) => React.ReactNode) => React.ReactNode;
}) {
  const token = useAuthStore((state) => state.accessToken);
  const accountID = useAuthStore((state) => state.user?.id);
  const { isFavorite, toggleFavorite, loadFavorites } = useFavorites();
  const showToast = useToastStore((state) => state.showToast);
  const [rename, setRename] = useState<SearchObject>();
  const [share, setShare] = useState<SearchObject>();
  const [convert, setConvert] = useState<SearchObject>();
  const [trash, setTrash] = useState<SearchObject>();
  const [moving, setMoving] = useState<SearchObject[]>([]);
  const moveResult = useRef<(keys: string[]) => void>();
  const archive = useRef<AbortController>();
  useEffect(() => {
    if (token) void loadFavorites(token);
  }, [token, loadFavorites]);
  useEffect(() => {
    return () => {
      archive.current?.abort();
      moveResult.current?.([]);
    };
  }, []);
  useOnFileConverted(onRefresh);
  const pick = (keys: string[]) => items.filter((object) => keys.includes(key(object)));
  const forbidden = (action: Parameters<typeof allowed>[1]) => (keys: string[]) =>
    !keys.length || pick(keys).some((object) => !allowed(object, action));
  const mutate = async (keys: string[], action: 'trash' | 'restore') => {
    if (!token) return [];
    if (action === 'restore' && useAuthStore.getState().user?.id !== accountID) return [];
    const result = await runExplorerBatch(token, pick(keys).map(entry), { kind: action });
    onRefresh();
    return [...result.succeeded];
  };
  const operations = (selected: string[]): SelectionOperation[] => [
    {
      kind: 'download',
      label: 'Скачать',
      disabled: forbidden('download'),
      run: async (keys) => {
        if (!token) return;
        archive.current?.abort();
        const controller = new AbortController();
        archive.current = controller;
        const blob = await downloadExplorerArchive(token, pick(keys).map(entry), controller.signal);
        if (!controller.signal.aborted) saveExplorerDownload(blob, 'SharedSpace.zip');
      },
    },
    {
      kind: 'move',
      label: 'Переместить',
      disabled: forbidden('move'),
      run: (keys) =>
        new Promise<string[]>((resolve) => {
          moveResult.current = resolve;
          setMoving(pick(keys));
        }),
    },
    ...(selected.length && pick(selected).every((object) => object.kind === 'files')
      ? [
          pick(selected).every((object) => isFavorite(object.item.id))
            ? ('unfavorite' as const)
            : ('favorite' as const),
        ]
      : []
    ).map(
      (kind): SelectionOperation => ({
        kind,
        label: kind === 'favorite' ? 'В избранное' : 'Убрать из избранного',
        disabled: (keys) => !keys.length || pick(keys).some((object) => object.kind !== 'files'),
        run: async (keys) =>
          runSelection(pick(keys), key, async (object) => {
            if (!token) throw new Error('Войдите в аккаунт');
            if (kind === 'favorite') {
              await addFavorite(token, object.item.id);
              useFavoritesStore.getState().addFavoriteId(object.item.id);
            } else {
              await removeFavorite(token, object.item.id);
              useFavoritesStore.getState().removeFavoriteId(object.item.id);
            }
          }),
      }),
    ),
    {
      kind: 'trash',
      label: 'В корзину',
      disabled: forbidden('trash'),
      confirm: 'Переместить выделенное в корзину?',
      run: (keys) => mutate(keys, 'trash'),
      undo: (keys) => mutate(keys, 'restore'),
    },
  ];
  async function single(operation: () => Promise<unknown>) {
    try {
      await operation();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось выполнить действие', 'error');
    }
  }
  const move = (objects: SearchObject[]) => {
    if (moving.length) return;
    setMoving(objects);
  };
  function render(item: SearchItem, kind: SearchKind) {
    if (kind === 'users') return null;
    const object: SearchObject = { kind, item };
    const shared = {
      id: item.id,
      name: item.name,
      showProperties: true,
      to: `/${kind}/${item.id}`,
      onRename: allowed(object, 'rename') ? () => setRename(object) : undefined,
      onMove: allowed(object, 'move') ? () => move([object]) : undefined,
      onDelete: allowed(object, 'trash') ? () => setTrash(object) : undefined,
      onShare: allowed(object, 'share') ? () => setShare(object) : undefined,
    };
    return kind === 'directories' ? (
      <FolderItem {...shared} sizeBytes={item.size} description={item.parent_name} />
    ) : (
      <FileItem
        {...shared}
        date={[item.parent_name, formatDate(item.updated_at)].filter(Boolean).join(' · ')}
        size={formatFileSize(item.size)}
        type={resolveFileIconType(item.mime_type || '', item.extension || '')}
        isFavorite={isFavorite(item.id)}
        onToggleFavorite={() => void single(() => toggleFavorite(item.id))}
        onDownload={
          allowed(object, 'download')
            ? () =>
                void single(async () => {
                  if (!token) return;
                  const { url } = await getFileContentUrl(token, item.id);
                  const response = await fetch(url);
                  if (!response.ok) throw new Error('Не удалось скачать файл');
                  saveExplorerDownload(await response.blob(), item.name);
                })
            : undefined
        }
        onConvert={
          allowed(object, 'rename') &&
          isConvertSupported(item.mime_type || '', item.extension || '')
            ? () => setConvert(object)
            : undefined
        }
      />
    );
  }
  if (!items.length) return <>{children(() => null)}</>;

  return (
    <>
      <SelectableExplorer keys={items.map(key)} operations={operations}>
        {(wrap) =>
          children((item, kind) =>
            kind === 'users' ? null : wrap(key({ item, kind }), 'list', render(item, kind)),
          )
        }
      </SelectableExplorer>
      {rename && (
        <RenameModal
          isOpen
          currentName={rename.item.name}
          extension={rename.kind === 'files' ? rename.item.extension : undefined}
          type={entry(rename).kind}
          onClose={() => setRename(undefined)}
          onRename={async (name) => {
            if (!token) return;
            if (rename.kind === 'files') await renameFile(token, rename.item.id, name);
            else await renameDirectory(token, rename.item.id, name);
            setRename(undefined);
            onRefresh();
          }}
        />
      )}
      {share && (
        <ShareLinkModal
          accessToken={token || ''}
          isOpen
          onClose={() => setShare(undefined)}
          itemId={share.item.id}
          itemName={share.item.name}
          itemType={entry(share).kind}
        />
      )}
      {convert && (
        <ConvertModal
          fileId={convert.item.id}
          fileName={convert.item.name}
          mimeType={convert.item.mime_type || ''}
          extension={convert.item.extension || ''}
          onClose={() => setConvert(undefined)}
        />
      )}
      {trash && (
        <ConfirmModal
          isOpen
          title={`Переместить «${trash.item.name}» в корзину?`}
          description="Файл или папку можно будет восстановить из корзины."
          confirmLabel="В корзину"
          onClose={() => setTrash(undefined)}
          onConfirm={async () => {
            const object = trash;
            await single(async () => {
              if (!token) return;
              const outcome = await runExplorerBatch(token, [entry(object)], { kind: 'trash' });
              if (!outcome.succeeded.size) throw new Error([...outcome.errors.keys()].join('; '));
              setTrash(undefined);
              onRefresh();
              let undone = false;
              showToast('Перемещено в корзину', 'undo', 'Отменить', async () => {
                if (undone || useAuthStore.getState().user?.id !== accountID) return;
                undone = true;
                await single(async () => {
                  const restored = await runExplorerBatch(token, [entry(object)], {
                    kind: 'restore',
                  });
                  if (!restored.succeeded.size) throw new Error('Не удалось восстановить');
                  onRefresh();
                });
              });
            });
          }}
        />
      )}
      {!!moving.length && (
        <MoveFileModal
          isOpen
          fileId={moving[0].item.id}
          fileName={moving[0].item.name}
          currentDirectoryId={moving[0].item.parent_id || ''}
          itemType={entry(moving[0]).kind}
          onClose={() => {
            moveResult.current?.([]);
            moveResult.current = undefined;
            setMoving([]);
          }}
          batch={{
            count: moving.length,
            hasFiles: moving.some((object) => object.kind === 'files'),
            folderIds: moving
              .filter((object) => object.kind === 'directories')
              .map((object) => object.item.id),
            move: async (destination) => {
              if (!token) return;
              const outcome = await runExplorerBatch(token, moving.map(entry), {
                kind: 'move',
                destination,
              });
              if (moveResult.current) {
                moveResult.current([...outcome.succeeded]);
                moveResult.current = undefined;
              } else
                showToast(
                  `Перемещено: ${outcome.succeeded.size}`,
                  outcome.errors.size ? 'error' : 'success',
                );
              setMoving([]);
              onRefresh();
            },
          }}
        />
      )}
    </>
  );
}
