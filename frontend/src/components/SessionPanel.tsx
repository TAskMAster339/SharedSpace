import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Film, Music2, UserPlus } from 'lucide-react';
import { dismissPlaybackChoice, type PlaybackChoice } from '../store/sessionPlayer';
import type { View } from './Together';
import { Avatar } from './ui/Avatar';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { formatPlaybackTime } from './ui/PlaybackSlider';

type Props = {
  view?: View;
  user: string;
  file?: string;
  position: number;
  joined: boolean;
  busy: boolean;
  send: (action: string, data?: object) => Promise<boolean | undefined>;
  onClose: () => void;
  onReturn: () => void;
};
type Page = 'main' | 'queue' | 'invite' | 'end';

export function SessionPanel({
  view,
  user,
  file,
  position,
  joined,
  busy,
  send,
  onClose,
  onReturn,
}: Props) {
  const [page, setPage] = useState<Page>('main');
  const [query, search] = useState('');
  const [selected, choose] = useState<string[]>([]);
  const [resume, setResume] = useState(position > 0);
  const content = useRef<HTMLDivElement>(null);
  const room = view?.Room;
  const host = room?.Host === user;
  const clip = view?.Files.find((f) => f.ID === (room?.File || file));
  const audio = room?.Audio ?? clip?.Audio;
  const Icon = audio ? Music2 : Film;
  const members = view?.Members.filter((p) => room?.Joined[p.ID]) ?? [];
  const available = view?.Members.filter((p) => p.ID !== user && !room?.Joined[p.ID]) ?? [];
  const invite = available.filter((p) => selected.includes(p.ID)).map((p) => p.ID);
  const results = available.filter((p) =>
    p.Name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const all = results.every((p) => invite.includes(p.ID));
  const [filter, setFilter] = useState('Все');
  const files = view?.Files ?? [];
  const queue = files.filter(
    (f) =>
      (filter === 'Все' || f.Audio === (filter === 'Музыка')) &&
      f.Name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const canChange = joined && (host || room?.Control) && files.length > (clip ? 1 : 0);
  const title =
    page === 'end'
      ? 'Завершить сеанс?'
      : page === 'invite'
        ? 'Пригласить участников'
        : page === 'queue'
          ? 'Очередь сеанса'
          : !view
            ? 'Совместный сеанс'
            : audio
              ? 'Совместное прослушивание'
              : 'Совместный просмотр';
  const back = () => {
    setPage('main');
    setFilter('Все');
    search('');
    choose([]);
  };
  useLayoutEffect(() => {
    const node = content.current;
    if (!node) return;
    node.parentElement?.scrollTo?.(0, 0);
    (node.querySelector<HTMLElement>('[data-initial]') ?? node).focus({ preventScroll: true });
  }, [page]);
  const summary = (
    <>
      <span className="grid size-11 shrink-0 place-items-center rounded-theme bg-brand-light text-brand">
        <Icon size={22} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium" title={clip?.Name}>
          {clip?.Name || 'Файл недоступен'}
        </span>
        <span className="block truncate text-xs text-theme-secondary" title={view?.Folder}>
          {view?.Folder}
        </span>
      </span>
    </>
  );
  const row = 'flex w-full items-center gap-3 text-left';
  const inviteForm = (
    <div className="space-y-3">
      <p className="text-sm text-theme-secondary">
        Присоединиться могут участники папки с доступом к файлу.
      </p>
      <input
        data-initial
        type="search"
        className="min-h-11 w-full rounded-theme border border-theme bg-theme-primary px-3 focus-visible:outline-brand"
        placeholder="Поиск участников"
        aria-label="Поиск участников"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {results.length ? (
        <>
          <button
            className="min-h-9 font-medium text-brand"
            onClick={() =>
              choose(
                all
                  ? invite.filter((id) => !results.some((p) => p.ID === id))
                  : Array.from(new Set([...invite, ...results.map((p) => p.ID)])),
              )
            }
          >
            {all ? 'Снять выделение' : 'Выбрать всех'}
          </button>
          <div className="max-h-[36dvh] overflow-y-auto">
            {results.map((p) => (
              <label
                key={p.ID}
                className={row + ' min-h-14 cursor-pointer rounded-theme px-1 hover:bg-theme-hover'}
              >
                <Avatar username={p.Name} className="size-9" />
                <span className="min-w-0 flex-1 truncate" title={p.Name}>
                  {p.Name}
                </span>
                <span className="text-xs text-theme-secondary">
                  {p.Online ? 'В сети' : 'Не в сети'}
                </span>
                <input
                  className="size-4 accent-brand"
                  type="checkbox"
                  checked={invite.includes(p.ID)}
                  onChange={(e) =>
                    choose(
                      e.target.checked ? [...invite, p.ID] : invite.filter((id) => id !== p.ID),
                    )
                  }
                />
              </label>
            ))}
          </div>
        </>
      ) : (
        <p className="py-3 text-theme-secondary">
          {query ? 'Никого не нашли' : 'Нет участников для приглашения'}
        </p>
      )}
      <Button
        className="min-h-11 w-full"
        disabled={busy || !clip || (!!room && !invite.length)}
        onClick={async () => {
          if (
            await send(room ? 'invite' : 'create', {
              File: file,
              Audio: clip?.Audio,
              Invite: invite,
              Position: resume ? position : 0,
            })
          )
            back();
        }}
      >
        {room
          ? 'Отправить приглашения' + (invite.length ? ' (' + invite.length + ')' : '')
          : invite.length
            ? 'Начать и пригласить (' + invite.length + ')'
            : 'Начать'}
      </Button>
    </div>
  );
  return (
    <Modal
      native
      isOpen
      title={title}
      onClose={onClose}
      maxWidth="sm"
      className={audio ? 'session-sheet session-audio' : 'session-sheet'}
    >
      <div
        ref={content}
        tabIndex={-1}
        className="space-y-5 text-sm text-theme-primary outline-none"
      >
        {page !== 'main' && page !== 'end' && (
          <button
            className="flex min-h-9 items-center gap-2 text-theme-secondary hover:text-brand"
            onClick={back}
          >
            <ArrowLeft size={16} />К сеансу
          </button>
        )}
        {!view ? (
          'Загрузка…'
        ) : page === 'end' ? (
          <>
            <p>
              Воспроизведение остановится у всех участников. Чтобы продолжить вместе, понадобится
              новый сеанс.
            </p>
            <Button data-initial className="min-h-11 w-full" onClick={back}>
              Отмена
            </Button>
            <Button
              variant="danger"
              className="min-h-11 w-full"
              disabled={busy || !host}
              onClick={() => void send('end')}
            >
              Завершить для всех
            </Button>
          </>
        ) : page === 'invite' ? (
          inviteForm
        ) : page === 'queue' && room ? (
          <div>
            <input
              data-initial
              type="search"
              className="mb-3 min-h-11 w-full rounded-theme border border-theme bg-theme-primary px-3"
              placeholder="Найти файл"
              aria-label="Найти файл"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="mb-3 flex gap-1">
              {['Все', 'Музыка', 'Видео'].map((kind) => (
                <button
                  key={kind}
                  aria-pressed={kind === filter}
                  className="min-h-10 flex-1 rounded-theme text-theme-secondary hover:bg-theme-hover aria-pressed:bg-brand-light aria-pressed:text-brand"
                  onClick={() => setFilter(kind)}
                >
                  {kind}
                </button>
              ))}
            </div>
            {!queue.length && (
              <p className="py-4 text-center text-theme-secondary">Файлы не найдены</p>
            )}
            {queue.map((f) => (
              <button
                key={f.ID}
                aria-current={f.ID === room.File}
                className={
                  row +
                  ' min-h-12 rounded-theme px-2 hover:bg-theme-hover aria-current:bg-brand-light aria-current:text-brand'
                }
                disabled={busy || !(host || room.Control) || f.ID === room.File}
                onClick={async () => {
                  if (
                    await send('switch', {
                      Playing: true,

                      File: f.ID,
                      Revision: room.Revision,
                    })
                  )
                    back();
                }}
              >
                {f.Audio ? (
                  <Music2 className="shrink-0" size={18} />
                ) : (
                  <Film className="shrink-0" size={18} />
                )}
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{f.Name}</span>
                {f.ID === room.File && <Check size={18} />}
              </button>
            ))}
          </div>
        ) : (
          <>
            {canChange ? (
              <button
                className={row + ' rounded-theme hover:bg-theme-hover'}
                aria-label={'Очередь сеанса, ' + clip?.Name}
                onClick={() => setPage('queue')}
              >
                {summary}
                <ChevronRight size={18} />
              </button>
            ) : (
              <div className={row}>{summary}</div>
            )}
            {!room ? (
              <>
                {position > 0 && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={resume}
                      onChange={() => setResume(!resume)}
                    />
                    С текущей позиции · {formatPlaybackTime(position)}
                  </label>
                )}
                {inviteForm}
              </>
            ) : !joined ? (
              <Button disabled={busy} onClick={() => void send('join', { Room: room.ID })}>
                Присоединиться к текущему сеансу
              </Button>
            ) : (
              <>
                <section className="border-t border-theme pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h3 className="font-semibold">Участники · {members.length}</h3>
                    {host && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex min-h-10 items-center gap-1.5"
                        onClick={() => setPage('invite')}
                      >
                        <UserPlus size={16} />
                        Пригласить
                      </Button>
                    )}
                  </div>
                  <ul className="mt-2 max-h-[32dvh] overflow-auto">
                    {members.map((p) => (
                      <li key={p.ID} className={row + ' min-h-12 py-2'}>
                        <Avatar username={p.Name} className="size-9" />
                        <span className="min-w-0 flex-1 truncate" title={p.Name}>
                          {p.Name}
                        </span>
                        <span
                          className={
                            p.ID === room.Host
                              ? 'rounded-theme bg-brand-light px-2 py-1 text-xs text-brand'
                              : 'text-xs text-theme-secondary'
                          }
                        >
                          {p.ID === room.Host ? 'Ведущий' : audio ? 'Слушатель' : 'Зритель'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
                <div className="border-t border-theme pt-4">
                  {host && (
                    <button
                      role="switch"
                      aria-checked={room.Control}
                      disabled={busy}
                      onClick={() => void send('control', { Control: !room.Control })}
                      className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-medium"
                    >
                      Управление для всех
                      <span
                        className={
                          'flex h-6 w-11 shrink-0 items-center rounded-full p-1 ' +
                          (room.Control
                            ? 'justify-end bg-brand'
                            : 'bg-theme-hover ring-1 ring-inset ring-theme')
                        }
                      >
                        <span
                          className={
                            'size-4 rounded-full ' +
                            (room.Control ? 'bg-[var(--text-on-brand)]' : 'bg-current')
                          }
                        />
                      </span>
                    </button>
                  )}
                  <p className="text-xs leading-5 text-theme-secondary">
                    {room.Control
                      ? 'Все участники могут переключать файлы, перематывать и ставить на паузу.'
                      : 'Воспроизведением управляет только ведущий.'}
                  </p>
                </div>
                <div className="space-y-1 border-t border-theme pt-4">
                  <Button className="min-h-11 w-full" onClick={onReturn}>
                    Вернуться к плееру
                  </Button>
                  <Button
                    className="min-h-11 w-full"
                    variant="danger"
                    disabled={busy}
                    onClick={() => (host ? setPage('end') : void send('leave'))}
                  >
                    {host ? 'Завершить сеанс' : 'Покинуть сеанс'}
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export function PlaybackChoicePanel({
  view,
  choice,
  host,
  busy,
  send,
}: Pick<Props, 'busy' | 'send'> & { view: View; choice: PlaybackChoice; host: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const room = view.Room;
  if (!room) return null;
  const current = view.Files.find((f) => f.ID === room.File);
  const target = view.Files.find((f) => f.ID === choice.file);
  const allowed = target && (host || room.Control);
  return (
    <Modal
      native
      isOpen
      title={confirm ? 'Завершить сеанс для всех?' : 'Идёт совместный сеанс'}
      onClose={dismissPlaybackChoice}
      maxWidth="sm"
    >
      <div className="space-y-4 text-sm text-theme-primary">
        <p className="break-words font-medium">
          {current?.Name}
          <span className="block text-xs text-theme-secondary">
            Участников · {Object.keys(room.Joined).length}
          </span>
        </p>
        <p className="text-theme-secondary [overflow-wrap:anywhere]">
          {confirm
            ? 'У всех участников остановится воспроизведение. Вы продолжите отдельно.'
            : target || choice.name
              ? 'Вы выбрали «' + (target?.Name ?? choice.name) + '».'
              : 'Этот файл не входит в очередь сеанса.'}
        </p>
        {!confirm && !allowed && (
          <p className="text-theme-secondary">
            {target
              ? 'Воспроизведением управляет ведущий.'
              : 'Для всех можно запустить только файл из папки сеанса.'}
          </p>
        )}
        {!confirm && allowed && (
          <Button
            disabled={busy}
            className="min-h-11 w-full"
            onClick={async () => {
              if (await send('switch', { Playing: true, File: target.ID, Revision: room.Revision }))
                dismissPlaybackChoice();
            }}
          >
            Воспроизвести для всех
          </Button>
        )}
        {choice.personal && (
          <Button
            className="min-h-11 w-full"
            variant={confirm ? 'danger' : 'secondary'}
            disabled={busy}
            onClick={() => {
              if (host && !confirm) setConfirm(true);
              else void send(host ? 'end' : 'leave');
            }}
          >
            {confirm
              ? 'Завершить и продолжить лично'
              : host
                ? 'Воспроизвести лично…'
                : 'Выйти и воспроизвести лично'}
          </Button>
        )}
        <Button className="min-h-11 w-full" variant="secondary" onClick={dismissPlaybackChoice}>
          Отмена
        </Button>
      </div>
    </Modal>
  );
}
