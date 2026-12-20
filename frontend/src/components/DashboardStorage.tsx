import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dices, FolderOpen, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StorageUsage } from '../api/users';
import { discover, Discovery } from '../api/dashboard';
import { Card, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { MantineProvider, RingProgress } from '@mantine/core';
import '@mantine/core/styles/RingProgress.css';
import { GridItemCaption } from './ui/GridItemCaption';
import { useAuthStore } from '../store/authStore';
import { getFileMetadata } from '../api/files';
import { FileIcon } from './ui/FileIcon';
import { FilePreview } from './ui/FilePreview';
import { formatFileSize } from '../utils/format';
import { resolveFileIconType } from '../utils/fileType';

export function StorageChart({ usage: u }: { usage: StorageUsage }) {
  const used = u.used_bytes,
    quota = u.quota_bytes;
  const folders = u.folders.filter((f) => f.size_bytes > 0).slice(0, 5);
  const parts: [string, number, string, string][] = [
    [
      'Личные файлы',
      u.personal_files_bytes ?? 0,
      'bg-brand',
      '/directories/' + (u.root_id || 'personal'),
    ],
    ['Общие папки', u.shared_files_bytes ?? 0, 'bg-teal-500', '/directories'],
    ['Корзина', u.trash_bytes, 'bg-amber-500', '/trash'],
  ];
  const rest = used - parts.reduce((a, p) => a + p[1], 0);
  if (rest > 0) parts.push(['Другие файлы', rest, 'bg-slate-400', '/settings']);
  const total = Math.max(quota, used, 1);
  const colors = ['var(--brand)', '#14b8a6', '#f59e0b', '#94a3b8'];
  const percent = used > 0 && used < quota / 100 ? '<1' : Math.round((100 * used) / total);
  return (
    <Card className="min-w-0 p-4">
      <CardTitle>Ваше хранилище</CardTitle>
      <div className="mt-3 flex flex-col items-center gap-1 text-center [--mantine-scale:1]">
        <MantineProvider
          withCssVariables={false}
          withGlobalClasses={false}
          getRootElement={() => undefined}
        >
          <RingProgress
            size={112}
            roundCaps={used > 0 && used < total / 100}
            thickness={9}
            rootColor="var(--border)"
            sections={parts
              .map(([, value], i) => ({
                value: (100 * value) / total,
                color: colors[i],
              }))
              .filter((section) => section.value > 0)}
            label={
              <div className="text-center text-lg font-semibold tabular-nums">
                {quota > 0 ? percent + '%' : '—'}
              </div>
            }
          />
        </MantineProvider>
        <div className="min-w-0">
          <strong className="text-lg tabular-nums">{formatFileSize(used)}</strong>{' '}
          <span className="text-sm text-theme-secondary">
            {quota > 0 ? 'из ' + formatFileSize(quota) : 'использовано'}
          </span>
          {quota > 0 && (
            <p className="mt-1 text-xs text-theme-secondary">
              {used >= quota ? 'Свободного места нет' : 'Свободно ' + formatFileSize(quota - used)}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3">
        {parts.map(([name, value, color, path]) => (
          <Link
            key={name}
            to={path}
            className="flex min-h-9 items-center gap-2 text-sm hover:text-brand"
          >
            <span className={'size-2.5 rounded-full ' + color} />
            {name}
            <span className="ml-auto tabular-nums text-theme-secondary">
              {formatFileSize(value)}
            </span>
          </Link>
        ))}
      </div>
      {folders.length > 0 && (
        <div className="mt-4 border-t border-theme pt-4">
          <h3 className="mb-2 text-sm font-medium">Крупные папки</h3>
          {folders.map((f) => (
            <Link
              className="block py-2 text-sm hover:text-brand"
              key={f.id}
              to={'/directories/' + f.id}
            >
              <span className="flex justify-between gap-3">
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-theme-secondary">
                  {formatFileSize(f.size_bytes)}
                </span>
              </span>
              <span className="mt-1 block h-1 rounded-full bg-theme-tertiary">
                <span
                  className="block h-full rounded-full bg-brand opacity-70"
                  style={{ width: (100 * f.size_bytes) / folders[0].size_bytes + '%' }}
                />
              </span>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

const filters = [
  ['', 'Все файлы'],
  ['image', 'Изображения'],
  ['video', 'Видео'],
  ['audio', 'Музыка'],
  ['document', 'Документы'],
];
const tiles = ['audio', 'pdf', 'video', 'img', 'xlsx', 'archive', 'code', 'text', 'presentation'];
const winner = 36;
const step = 60;
const finish = -(winner + 0.5) * step;

function DiscoveryPreview({ token, file, icon }: { token: string; file: Discovery; icon: string }) {
  const [cover, setCover] = useState<string>();
  useEffect(() => {
    if (icon !== 'audio') return;
    const controller = new AbortController();
    getFileMetadata(token, file.id, controller.signal)
      .then((metadata) => {
        if (!controller.signal.aborted) setCover(metadata.cover_url);
      })
      .catch(() => setCover(undefined));
    return () => controller.abort();
  }, [token, file.id, icon]);
  return cover ? (
    <img
      src={cover}
      alt=""
      className="size-full rounded-theme object-contain"
      onError={() => setCover(undefined)}
    />
  ) : (
    <FilePreview posterOnly fileId={file.id} type={icon} fill size={64} className="text-brand" />
  );
}

let winnerCache: { user: string; type: string; file: Discovery } | undefined;
useAuthStore.subscribe((next, prev) => {
  if (next.user?.id !== prev.user?.id) winnerCache = undefined;
});

export function Roulette({ token, root, user }: { token: string; root: string; user: string }) {
  const [type, setType] = useState(() => (winnerCache?.user === user ? winnerCache.type : ''));
  const [round, setRound] = useState(0);
  const spin = () => {
    winnerCache = undefined;
    setRound((n) => n + 1);
  };
  const [file, setFile] = useState<Discovery>();
  const [state, setState] = useState<'loading' | 'rolling' | 'ready' | 'empty' | 'error'>(
    'loading',
  );
  const last = useRef('');
  const strip = useRef<HTMLDivElement>(null);
  const busy = state === 'loading' || state === 'rolling';
  useEffect(() => {
    const c = new AbortController();
    setState('loading');
    const cached =
      winnerCache?.user === user && winnerCache.type === type ? winnerCache.file : undefined;
    if (cached) {
      getFileMetadata(token, cached.id, c.signal)
        .then((metadata) => {
          if (c.signal.aborted) return;
          const restored = {
            ...cached,
            name: metadata.filename,
            size: metadata.size,
            mime: metadata.mime_type,
            directory: metadata.directory_id,
            folder: metadata.directory_id === cached.directory ? cached.folder : 'Открыть папку',
          };
          last.current = cached.id;
          setFile(restored);
          setState('ready');
        })
        .catch((error) => {
          if (c.signal.aborted) return;
          if ([403, 404, 410].includes(error.status)) {
            winnerCache = undefined;
            setRound((n) => n + 1);
          } else setState('error');
        });
      return () => c.abort();
    }
    let timer: number | undefined;
    const fade =
      last.current &&
      strip.current?.animate &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? new Promise<void>((resolve) => {
            timer = window.setTimeout(resolve, 320);
          })
        : undefined;
    Promise.all([discover(token, type, last.current, c.signal), fade])
      .then(([result]) => {
        if (c.signal.aborted) return;
        if (!result) {
          setFile(undefined);
          setState('empty');
          return;
        }
        winnerCache = { user, type, file: result };
        last.current = result.id;
        setFile(result);
        setState('rolling');
      })
      .catch(() => {
        if (!c.signal.aborted) {
          setFile(undefined);
          setState('error');
        }
      });
    return () => {
      c.abort();
      window.clearTimeout(timer);
    };
  }, [token, type, round, user]);
  const start = round ? -510 : -1350;
  useLayoutEffect(() => {
    if (state !== 'rolling') return;
    if (
      !strip.current?.animate ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setState('ready');
      return;
    }
    const animation = strip.current.animate(
      [{ transform: 'translateX(' + start + 'px)' }, { transform: 'translateX(' + finish + 'px)' }],
      { duration: round ? 3000 : 1350, easing: 'cubic-bezier(.12,.55,.18,1)' },
    );
    animation.onfinish = () => setState('ready');
    return () => animation.cancel();
  }, [state, round, start]);
  const result = state === 'ready' ? file : undefined;
  const icon = file && resolveFileIconType(file.mime, file.name.split('.').pop() || '');
  return (
    <Card className="min-w-0 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Случайный файл</CardTitle>
        <select
          aria-label="Тип случайного файла"
          className="min-h-9 max-w-full rounded-theme border border-theme bg-theme-secondary px-2 text-sm"
          disabled={busy}
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            spin();
          }}
        >
          {filters.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div
        className="relative my-3 h-56 overflow-hidden rounded-theme bg-theme-tertiary"
        data-ready={!!result}
      >
        <div className="discovery-reel absolute inset-x-0 top-[calc(50%-2.5rem)] h-20" aria-hidden>
          <div className="absolute inset-0 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)]">
            <div
              ref={strip}
              className="absolute left-1/2 top-0 flex h-full w-max items-center"
              style={{ transform: 'translateX(' + (state === 'loading' ? start : finish) + 'px)' }}
            >
              {Array.from({ length: winner + 13 }, (_, i) => {
                const selected = i === winner && icon;
                const kind = selected || tiles[(i * 5 + round * 2) % tiles.length];
                return (
                  <div key={i} style={{ width: step }} className="grid place-items-center">
                    <span
                      className={
                        'grid size-12 place-items-center overflow-hidden rounded-theme border border-theme ' +
                        (selected && result
                          ? 'discovery-winner bg-brand-light'
                          : 'bg-theme-secondary')
                      }
                    >
                      <FileIcon
                        type={kind}
                        size={25}
                        className={
                          ['text-brand', 'text-teal-500', 'text-violet-500', 'text-amber-500'][
                            i % 4
                          ]
                        }
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <span className="absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 rounded-theme border-2 border-brand" />
          <span className="absolute left-1/2 top-0 -translate-x-1/2 border-x-[6px] border-t-[7px] border-transparent border-t-brand" />
        </div>
        {file && icon && (
          <div className="discovery-card absolute inset-0" aria-hidden={!result}>
            <Link
              to={'/files/' + file.id}
              tabIndex={result ? 0 : -1}
              className="flex size-full flex-col items-center justify-center rounded-theme p-2 hover:bg-theme-hover focus-visible:ring-inset"
            >
              <div className="h-40 w-full min-h-0">
                <DiscoveryPreview key={file.id} token={token} file={file} icon={icon} />
              </div>
              <GridItemCaption name={file.name} size={formatFileSize(file.size)} />
            </Link>
          </div>
        )}
      </div>
      <div className="flex h-5 min-w-0 items-center justify-center text-sm" aria-live="polite">
        {result ? (
          <Link
            to={'/directories/' + result.directory}
            className="mt-1 flex max-w-full items-center gap-1 text-xs text-theme-secondary hover:text-brand"
          >
            <FolderOpen size={14} className="shrink-0" />
            <span className="truncate">
              {result.directory === root ? 'Личное хранилище' : result.folder}
            </span>
            <span className="sr-only">
              {result.name}, {formatFileSize(result.size)}
            </span>
          </Link>
        ) : (
          <span className="text-theme-secondary">
            {busy
              ? 'Выбираем файл…'
              : state === 'error'
                ? 'Не удалось выбрать файл'
                : 'Нет файлов этого типа'}
          </span>
        )}
      </div>
      <div className="mt-3 flex h-11 items-stretch justify-center gap-2">
        {result && (
          <Link
            className="inline-flex items-center gap-1 rounded-theme bg-brand px-3 text-sm font-medium text-theme-on-brand hover:bg-brand-hover"
            to={'/files/' + result.id}
          >
            Открыть <ArrowRight size={16} />
          </Link>
        )}
        <Button
          disabled={busy}
          variant={result ? 'secondary' : 'primary'}
          className="inline-flex items-center justify-center gap-2 px-3"
          onClick={spin}
        >
          <Dices size={18} />
          {state === 'error' ? 'Повторить' : busy ? 'Выбираем…' : 'Ещё раз'}
        </Button>
      </div>
    </Card>
  );
}
