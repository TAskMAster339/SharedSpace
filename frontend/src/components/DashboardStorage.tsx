import React, { useEffect, useRef, useState } from 'react';
import { Dices, FolderOpen, Music2, Film, Image, FileText, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StorageUsage } from '../api/users';
import { discover, Discovery } from '../api/dashboard';
import { Card, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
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
  return (
    <Card className="min-w-0">
      <CardTitle>Ваше хранилище</CardTitle>
      <div className="mb-3 mt-4 flex flex-wrap items-baseline justify-between gap-1">
        <div>
          <strong className="text-xl tabular-nums">{formatFileSize(used)}</strong>{' '}
          <span className="text-sm text-theme-secondary">
            {quota > 0 ? 'из ' + formatFileSize(quota) : 'использовано'}
          </span>
        </div>
        {quota > 0 && (
          <span className="text-sm font-medium">
            {used > 0 && used < quota / 100 ? '<1' : Math.round((100 * used) / quota)}%
          </span>
        )}
      </div>
      <div aria-hidden className="flex h-3 overflow-hidden rounded-full bg-theme-tertiary">
        {parts.map(([name, value, color]) => (
          <span
            key={name}
            className={color}
            style={{ width: (100 * value) / total + '%', minWidth: value > 0 ? 2 : 0 }}
          />
        ))}
      </div>
      {quota > 0 && (
        <p className="mt-2 text-xs text-theme-secondary">
          {used >= quota ? 'Свободного места нет' : 'Свободно ' + formatFileSize(quota - used)}
        </p>
      )}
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
export function Roulette({ token, root }: { token: string; root: string }) {
  const [type, setType] = useState('');
  const [file, setFile] = useState<Discovery>();
  const [state, setState] = useState<'ready' | 'busy' | 'empty' | 'error'>('ready');
  const last = useRef('');
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  const spin = async () => {
    const controller = new AbortController();
    request.current = controller;
    setState('busy');
    setFile(undefined);
    try {
      const [chosen] = await Promise.all([
        discover(token, type, last.current, controller.signal),
        new Promise((resolve) =>
          window.setTimeout(
            resolve,
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 720,
          ),
        ),
      ]);
      if (controller.signal.aborted) return;
      if (chosen) {
        last.current = chosen.id;
        setFile(chosen);
      }
      setState(chosen ? 'ready' : 'empty');
    } catch {
      if (!controller.signal.aborted) setState('error');
    }
  };
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Случайная находка</CardTitle>
        <select
          aria-label="Тип случайного файла"
          className="min-h-9 max-w-full rounded-theme border border-theme bg-theme-secondary px-2 text-sm"
          disabled={state === 'busy'}
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setFile(undefined);
            setState('ready');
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
        className="my-4 flex min-h-36 flex-col items-center justify-center overflow-hidden rounded-theme bg-theme-tertiary px-3 py-4 text-center"
        aria-live="polite"
      >
        {file ? (
          <>
            <Link
              className="flex w-full flex-col items-center gap-2 hover:text-brand"
              to={'/files/' + file.id}
            >
              <span className="relative block h-20 w-32 overflow-hidden rounded-theme">
                <FilePreview
                  key={file.id}
                  fileId={file.id}
                  type={resolveFileIconType(file.mime, file.name.split('.').pop() || '')}
                  size={46}
                  fill
                />
              </span>
              <strong className="w-full truncate text-sm" title={file.name}>
                {file.name}
              </strong>
            </Link>
            <Link
              to={'/directories/' + file.directory}
              className="mt-1 flex max-w-full items-center gap-1 text-xs text-theme-secondary hover:text-brand"
            >
              <FolderOpen size={14} className="shrink-0" />
              <span className="truncate">
                {file.directory === root ? 'Личное хранилище' : file.folder}
              </span>{' '}
              · {formatFileSize(file.size)}
            </Link>
          </>
        ) : (
          <>
            <div className="relative flex w-full justify-center overflow-hidden py-1" aria-hidden>
              <div className={'flex shrink-0 gap-3 ' + (state === 'busy' ? 'discovery-spin' : '')}>
                {[Film, FileText, Image, Music2, Film, FileText, Image, Music2, Film].map(
                  (Icon, i) => (
                    <span
                      key={i}
                      className={
                        'grid size-12 place-items-center rounded-theme ' +
                        (i === 4
                          ? 'bg-brand-light text-brand'
                          : 'bg-theme-secondary text-theme-muted')
                      }
                    >
                      <Icon size={23} />
                    </span>
                  ),
                )}
              </div>
              <span className="absolute inset-y-0 w-14 rounded-theme border-2 border-brand" />
            </div>
            <p className="mt-3 text-sm text-theme-secondary">
              {state === 'busy'
                ? 'Выбираем файл…'
                : state === 'error'
                  ? 'Не удалось выбрать файл'
                  : state === 'empty'
                    ? 'Нет файлов этого типа'
                    : 'Что найдётся в личном хранилище?'}
            </p>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {file && (
          <Link
            className="inline-flex min-h-11 items-center gap-1 rounded-theme bg-brand px-4 text-sm font-medium text-theme-on-brand hover:bg-brand-hover"
            to={'/files/' + file.id}
          >
            Открыть <ArrowRight size={16} />
          </Link>
        )}
        <Button
          disabled={state === 'busy'}
          className="inline-flex min-h-11 items-center justify-center gap-2"
          variant={file ? 'secondary' : 'primary'}
          onClick={() => void spin()}
        >
          <Dices size={18} />
          {file ? 'Ещё раз' : state === 'error' ? 'Повторить' : 'Крутить рулетку'}
        </Button>
      </div>
    </Card>
  );
}
