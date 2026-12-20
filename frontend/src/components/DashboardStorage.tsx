import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dices, FolderOpen, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StorageUsage } from '../api/users';
import { discover, Discovery } from '../api/dashboard';
import { Card, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { MantineProvider, RingProgress } from '@mantine/core';
import '@mantine/core/styles/RingProgress.css';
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

export function Roulette({ token, root }: { token: string; root: string }) {
  const [type, setType] = useState('');
  const [round, setRound] = useState(0);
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
    setFile(undefined);
    discover(token, type, last.current, c.signal)
      .then((result) => {
        if (c.signal.aborted) return;
        if (!result) {
          setState('empty');
          return;
        }
        last.current = result.id;
        setFile(result);
        setState('rolling');
      })
      .catch(() => {
        if (!c.signal.aborted) setState('error');
      });
    return () => c.abort();
  }, [token, type, round]);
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
      [
        { transform: 'translateX(' + (round ? -510 : -1350) + 'px)' },
        { transform: 'translateX(' + finish + 'px)' },
      ],
      { duration: round ? 3000 : 1350, easing: 'cubic-bezier(.12,.55,.18,1)' },
    );
    animation.onfinish = () => setState('ready');
    return () => animation.cancel();
  }, [state, round]);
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
            setRound((n) => n + 1);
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
        className="relative my-3 h-20 overflow-hidden rounded-theme bg-theme-tertiary"
        aria-hidden
      >
        <div className="absolute inset-0 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_18%,black_82%,transparent)]">
          <div
            ref={strip}
            className="absolute left-1/2 top-0 flex h-full w-max items-center"
            style={{ transform: 'translateX(' + finish + 'px)' }}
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
                    {selected && result ? (
                      <FilePreview key={result.id} fileId={result.id} type={kind} size={30} />
                    ) : (
                      <FileIcon
                        type={kind}
                        size={25}
                        className={
                          ['text-brand', 'text-teal-500', 'text-violet-500', 'text-amber-500'][
                            i % 4
                          ]
                        }
                      />
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <span className="absolute left-1/2 top-1/2 size-14 -translate-x-1/2 -translate-y-1/2 rounded-theme border-2 border-brand" />
        <span className="absolute left-1/2 top-0 -translate-x-1/2 border-x-[6px] border-t-[7px] border-transparent border-t-brand" />
      </div>
      <div
        className="flex h-12 min-w-0 flex-col items-center justify-center text-sm"
        aria-live="polite"
      >
        {result ? (
          <>
            <Link
              className="block w-full truncate text-center font-medium hover:text-brand"
              title={result.name}
              to={'/files/' + result.id}
            >
              {result.name}
            </Link>
            <Link
              to={'/directories/' + result.directory}
              className="mt-1 flex max-w-full items-center gap-1 text-xs text-theme-secondary hover:text-brand"
            >
              <FolderOpen size={14} className="shrink-0" />
              <span className="truncate">
                {result.directory === root ? 'Личное хранилище' : result.folder}
              </span>
              <span className="shrink-0">· {formatFileSize(result.size)}</span>
            </Link>
          </>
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
          onClick={() => setRound((n) => n + 1)}
        >
          <Dices size={18} />
          {state === 'error' ? 'Повторить' : busy ? 'Выбираем…' : 'Ещё раз'}
        </Button>
      </div>
    </Card>
  );
}
