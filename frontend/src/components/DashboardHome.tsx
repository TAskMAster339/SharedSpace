import { defaults, WidgetGrip, WidgetSettings, Memories, PinnedFolders } from './DashboardWidgets';
import { Widget, WidgetLayout } from '../api/dashboard';
import {
  Settings2,
  ChevronDown,
  ListChecks,
  UserPlus,
  UserCheck,
  Pencil,
  TextCursorInput,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Circle, Upload, Users, ArrowRight, FolderPlus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { overview, Overview, recentlyOpened } from '../api/dashboard';
import { resolveFileIconType, FILE_TYPE_LABELS } from '../utils/fileType';
import { formatFileSize } from '../utils/format';
import { FileMetadata } from '../api/files';
import { getStorageUsage, StorageUsage } from '../api/users';
import { useAuth } from '../hooks/useAuth';
import { DashboardMusic } from './DashboardMusic';
import { useSessionPlayer } from '../store/sessionPlayer';
import { useUploadStore } from '../store/uploadStore';
import { useDragDropStore } from '../store/dragDropStore';
import { invitePath } from './Together';
import Invitations from './Invitations';
import { Roulette, StorageChart } from './DashboardStorage';
import { FilePreview } from './ui/FilePreview';
import { Card, CardTitle } from './ui/Card';
import { Button } from './ui/Button';
import { formatPlaybackTime } from './ui/PlaybackSlider';

const activityIcons: Record<string, typeof Upload> = {
  invite: UserPlus,
  accepted: UserCheck,
  edit: Pencil,
  rename: TextCursorInput,
  delete: Trash2,
  role: ShieldCheck,
  file: Upload,
};
type Activity = { created: string; title: string; detail: string; path: string; kind: string };
type Props = {
  token: string;
  root: string;
  refresh: () => void;
  share?: () => void;

  revision: number;
};
const rowBase =
  'flex min-h-12 w-full rounded-theme px-2 py-2 text-left text-sm hover:bg-theme-hover focus-visible:outline-brand motion-safe:transition-colors';
const row = rowBase + ' items-center gap-3';
const tile = 'grid size-10 shrink-0 place-items-center rounded-theme bg-brand-light text-brand';

export function DashboardHome({ token, root, refresh, share, revision }: Props) {
  const { user, firstName } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<Overview>();
  const [storage, setStorage] = useState<StorageUsage>();
  const [opened, setOpened] = useState<FileMetadata[]>([]);
  const [events, setEvents] = useState<Activity[]>([]);
  const [failed, setFailed] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [retry, again] = useState(0);

  const joined = useSessionPlayer((s) => s.joinedRoom);
  const rootId = storage?.root_id || (root === 'personal' ? '' : root);
  const uid = user?.id || '';
  useEffect(() => {
    const drag = useDragDropStore.getState();
    drag.setTargetDirectoryId(rootId || null);
    return () => drag.setTargetDirectoryId(null);
  }, [rootId]);
  useEffect(() => {
    let request: AbortController | undefined;
    let timer: number;
    const reload = () => {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      overview(token, signal)
        .then((result) => {
          if (!signal.aborted) {
            setData(result);
            setFailed(false);
          }
        })
        .catch(() => {
          if (!signal.aborted) {
            setFailed(true);
            setData(undefined);
          }
        });
    };
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reload, 300);
    };
    reload();
    const interval = window.setInterval(() => {
      if (!document.hidden) reload();
    }, 60000);
    window.addEventListener('media-sync', changed);
    window.addEventListener('focus', changed);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      window.clearTimeout(timer);
      window.removeEventListener('media-sync', changed);
      window.removeEventListener('focus', changed);
    };
  }, [token, revision, retry]);
  useEffect(() => {
    const c = new AbortController(),
      { signal } = c;
    getStorageUsage(token, 'size', signal)
      .then((result) => {
        if (!signal.aborted) {
          setStorage(result);
          setStorageFailed(false);
        }
      })
      .catch(() => {
        if (!signal.aborted) {
          setStorage(undefined);
          setStorageFailed(true);
        }
      });
    apiRequest<{ items: Activity[] }>('/notifications', { token, signal })
      .then((p) => {
        if (!signal.aborted)
          setEvents(
            p.items.filter(
              (n) =>
                n.path &&
                ['invite', 'accepted', 'edit', 'rename', 'delete', 'role'].includes(n.kind),
            ),
          );
      })
      .catch(() => {
        if (!signal.aborted) setEvents([]);
      });
    return () => c.abort();
  }, [token, uid, revision, retry]);
  useEffect(() => {
    let current: AbortController | undefined;
    const load = () => {
      current?.abort();
      current = new AbortController();
      const { signal } = current;
      recentlyOpened(token, uid, signal).then((list) => {
        if (!signal.aborted) setOpened(list);
      });
    };
    const sync = (event: StorageEvent) => {
      if (event.key === 'opened-files:' + uid) load();
    };
    load();
    window.addEventListener('file-opened', load);
    window.addEventListener('storage', sync);
    return () => {
      current?.abort();
      window.removeEventListener('file-opened', load);
      window.removeEventListener('storage', sync);
    };
  }, [token, uid, revision]);
  const activity = [
    ...events,
    ...(data?.activity ?? []).map((f) => ({
      created: f.created,
      title: f.name,
      detail:
        (f.owner === user?.username ? 'Вы загрузили файл' : f.owner + ' добавил файл') +
        ' · ' +
        (f.directory === rootId ? 'Личное хранилище' : f.folder),
      path: '/files/' + f.id,
      kind: 'file',
    })),
  ]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, 6);
  const steps = [
    { text: 'Создать аккаунт', done: true },
    { text: 'Добавить файл', done: data?.hasFiles, action: () => input.current?.click() },
    { text: 'Создать общую папку', done: data?.hasFolder },
    { text: 'Поделиться файлом', done: data?.hasLink, action: share },
  ];
  const completed = steps.filter((s) => s.done).length;
  const empty =
    data &&
    !data.hasFiles &&
    !data.hasFolder &&
    !data.sessions.length &&
    !data.videos.length &&
    !data.activity.length &&
    !opened.length;

  const videos = data?.videos ?? [];
  const sessions = data?.sessions ?? [];
  const create = (
    <Link
      to="/directories#create"
      className="inline-flex min-h-10 items-center gap-2 rounded-theme text-sm font-medium text-brand hover:underline"
    >
      <FolderPlus size={17} />
      Создать общую папку
    </Link>
  );
  const upload = (
    <Button
      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2"
      disabled={!rootId}
      onClick={() => input.current?.click()}
    >
      <Upload size={17} />
      {empty ? 'Загрузить первый файл' : 'Загрузить'}
    </Button>
  );

  const [draft, setDraft] = useState<WidgetLayout>();
  const editing = !!draft;
  const layout = draft ?? data?.layout ?? defaults;
  const widgets: Record<Widget, React.ReactNode> = {
    music: data && <DashboardMusic token={token} revision={revision} />,
    memories: data?.memories?.length ? <Memories items={data.memories} /> : null,
    pins: data?.pins?.length ? (
      <PinnedFolders items={data.pins} token={token} refresh={refresh} />
    ) : null,
    storage: storage ? (
      <StorageChart usage={storage} />
    ) : storageFailed ? (
      <button className="text-sm text-brand" onClick={() => again((n) => n + 1)}>
        Не удалось получить статистику. Повторить
      </button>
    ) : null,
    videos: !!videos.length && (
      <Card className="p-4">
        <CardTitle>Продолжить</CardTitle>
        <div className="mt-2">
          {videos.map((v) => (
            <Link className={row} key={v.id} to={'/files/' + v.id}>
              <span className="relative block h-12 w-16 sm:w-20 shrink-0 overflow-hidden rounded-theme bg-theme-tertiary">
                <FilePreview posterOnly fileId={v.id} type="video" fill />
              </span>
              <span className="min-w-0 flex-1 truncate">
                {v.name}
                <span className="block whitespace-normal text-xs text-theme-secondary">
                  Продолжить с {formatPlaybackTime(v.position)}
                </span>
              </span>
              <ArrowRight size={17} />
            </Link>
          ))}
        </div>
      </Card>
    ),
    sessions: !!sessions.length && (
      <Card className="p-4">
        <CardTitle>Сейчас вместе</CardTitle>
        {sessions.map((s) => (
          <div key={s.room} className="mt-3 flex flex-wrap items-center gap-2">
            <span className={tile}>
              <Users size={20} />
            </span>
            <span className="min-w-0 flex-1 basis-32 truncate text-sm">
              {s.name}
              <span className="block truncate text-xs text-theme-secondary">
                {s.folder} · Участников {s.count}
              </span>
            </span>
            <Button
              disabled={!!joined && joined !== s.room}
              onClick={() => invitePath('/directories/' + s.directory + '?session=' + s.room)}
            >
              {joined === s.room ? 'Вернуться' : 'Присоединиться'}
            </Button>
          </div>
        ))}
      </Card>
    ),
    recent: data && !empty && (
      <Card className="p-4">
        <CardTitle>Недавние файлы</CardTitle>
        {opened.length ? (
          <ul className="mt-2">
            {opened.map((file) => {
              const type = resolveFileIconType(file.mime_type, file.extension);
              return (
                <li key={file.id}>
                  <Link className={row} to={'/files/' + file.id}>
                    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-theme bg-theme-tertiary">
                      <FilePreview fileId={file.id} type={type} size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium" title={file.filename}>
                        {file.filename}
                      </span>
                      <span className="block truncate text-xs text-theme-secondary">
                        {FILE_TYPE_LABELS[type]} · {formatFileSize(file.size)}
                      </span>
                    </span>
                    <ArrowRight size={17} className="shrink-0 text-theme-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-theme-secondary">
            Здесь появятся файлы, которые вы откроете в этом браузере.
          </p>
        )}
      </Card>
    ),
    activity: !!activity.length && (
      <Card className="order-1 p-4">
        <CardTitle>Недавняя активность</CardTitle>
        <div className="mt-2 divide-y divide-[var(--border)]">
          {activity.map((item) => {
            const Icon = activityIcons[item.kind] ?? Upload;
            return (
              <div key={item.path + item.created + item.kind} className="py-0.5">
                <Link className={rowBase + ' items-center gap-3'} to={item.path}>
                  <Icon aria-hidden="true" size={18} className="shrink-0 text-brand" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.title}</span>
                    <span className="block truncate text-xs text-theme-secondary">
                      {item.detail}
                    </span>
                  </span>
                  <time
                    className="shrink-0 whitespace-nowrap text-xs tabular-nums text-theme-muted"
                    dateTime={item.created}
                  >
                    {new Date(item.created).toLocaleString('ru', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </Link>
              </div>
            );
          })}
        </div>
      </Card>
    ),
    roulette: data && (data.hasFiles || data.activity.length > 0) && (
      <Roulette key={uid} user={uid} token={token} root={rootId} />
    ),
  };
  const columns = [layout.left, layout.right].map((ids) =>
    ids.filter((id) => !layout.hidden.includes(id) && widgets[id]),
  );
  if (
    !editing &&
    !data?.layout &&
    columns[0].length <= 2 &&
    columns[1].includes('roulette') &&
    columns[1].includes('storage')
  ) {
    columns[1] = columns[1].filter((id) => id !== 'storage');
    columns[0].push('storage');
  }
  const configure = (
    <button
      aria-label="Настроить дашборд"
      title="Настроить дашборд"
      className="snow-button grid size-11 shrink-0 place-items-center rounded-theme border border-theme text-theme-secondary hover:bg-theme-hover hover:text-brand"
      onClick={() => setDraft(layout)}
      disabled={editing}
    >
      <Settings2 size={19} />
    </button>
  );
  return (
    <div className={editing ? 'dashboard-editing' : undefined}>
      <div className="min-w-0 space-y-4">
        <input
          ref={input}
          hidden
          multiple
          type="file"
          aria-label="Выбрать файлы"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (rootId && files.length) useUploadStore.getState().addTasks(files, rootId);
            e.target.value = '';
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold [overflow-wrap:anywhere]">
            {empty ? 'Добро пожаловать' : 'С возвращением'}, {firstName || user?.username}!
          </h1>
          <div className="flex items-center gap-2">
            {data && configure}
            {!empty && upload}
          </div>
        </div>
        {failed && (
          <button className="text-sm text-brand" onClick={() => again((n) => n + 1)}>
            Не удалось обновить сводку. Повторить
          </button>
        )}
        <Invitations onAccepted={refresh} />
        {empty && (
          <section className="snow-widget flex min-h-60 flex-col items-center justify-center gap-3 rounded-theme border-2 border-dashed border-brand/40 bg-brand-light px-5 py-8 text-center">
            <Upload size={34} className="text-brand" />
            <h2 className="text-xl font-semibold">Начните с первого файла</h2>
            <p className="text-sm text-theme-secondary">
              Перетащите файлы сюда или выберите их на устройстве. Они появятся в личном хранилище.
            </p>
            {upload}
          </section>
        )}
        {data &&
          completed < 4 &&
          (empty ||
            (data.hasFiles && !data.hasFolder && !data.hasLink && data.activity.length < 4)) && (
            <details className="group border-b border-theme pb-2">
              <summary className="snow-button flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-theme px-2 text-sm hover:bg-theme-hover focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                <ListChecks size={18} aria-hidden="true" className="text-brand" />
                <span className="font-medium">Начало работы</span>
                <span aria-hidden="true" className="ml-auto flex gap-1 max-[380px]:hidden">
                  {steps.map((step) => (
                    <span
                      key={step.text}
                      className={
                        'h-1 w-4 rounded-full ' + (step.done ? 'bg-brand' : 'bg-theme-tertiary')
                      }
                    />
                  ))}
                </span>
                <span className="whitespace-nowrap text-theme-secondary max-[380px]:ml-auto">
                  {completed} из 4
                </span>
                <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
              </summary>
              <div className="grid gap-x-4 px-2 sm:grid-cols-2 lg:grid-cols-4">
                {steps.map((s, i) => (
                  <div key={s.text} className="flex min-h-10 items-center gap-3 text-sm">
                    {s.done ? (
                      <Check className="text-brand" size={18} />
                    ) : (
                      <Circle className="text-theme-muted" size={16} />
                    )}
                    {s.done ? (
                      <span className="text-theme-secondary">{s.text}</span>
                    ) : i === 2 ? (
                      create
                    ) : (
                      <button
                        disabled={!s.action}
                        onClick={s.action}
                        className="text-brand hover:underline disabled:text-theme-muted"
                      >
                        {s.text}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}

        {data && !empty && !columns.some((ids) => ids.length) && (
          <button
            className="text-sm text-brand"
            onClick={() => setDraft(layout)}
            disabled={editing}
          >
            Выбрать виджеты
          </button>
        )}
        <div
          className={
            'grid grid-cols-1 items-start gap-4 ' +
            (editing
              ? 'min-[1340px]:grid-cols-2'
              : columns.every((ids) => ids.length)
                ? 'lg:grid-cols-[minmax(0,1.55fr)_minmax(20rem,1fr)]'
                : '')
          }
        >
          {columns.map((ids, i) => {
            const side = i === 0 ? 'left' : 'right';
            return (
              (editing || ids.length > 0) && (
                <div
                  key={side}
                  data-widget-side={editing ? side : undefined}
                  className="min-w-0 space-y-4"
                >
                  {editing && (
                    <div className="text-sm font-medium text-theme-secondary">
                      {i === 0 ? 'Левая колонка' : 'Правая колонка'}
                    </div>
                  )}
                  {ids.map((id) => (
                    <div
                      key={id}
                      data-widget-side={editing ? side : undefined}
                      data-widget-id={editing ? id : undefined}
                      className={
                        editing
                          ? 'rounded-theme border border-dashed border-theme p-1'
                          : 'snow-widget min-w-0 empty:hidden'
                      }
                    >
                      {editing && <WidgetGrip header id={id} layout={layout} change={setDraft} />}
                      {widgets[id]}
                    </div>
                  ))}
                  {editing && (
                    <div className="rounded-theme border border-dashed border-theme p-3 text-center text-sm text-theme-muted">
                      Перетащите сюда
                    </div>
                  )}
                </div>
              )
            );
          })}
        </div>
      </div>
      {editing && (
        <WidgetSettings
          token={token}
          draft={layout}
          setDraft={setDraft}
          close={() => setDraft(undefined)}
          saved={(next) => {
            setData((old) => (old ? { ...old, layout: next } : old));
            setDraft(undefined);
            refresh();
          }}
        />
      )}
    </div>
  );
}
