import React, { useEffect, useState } from 'react';
import { changeOwnership, TransferTarget } from '../../api/ownership';
import { searchUsers, SearchedUser } from '../../api/users';
import { useToastStore } from '../../hooks/useToast';
import { Button } from './Button';
import { Modal } from './Modal';

const input =
  'mt-2 block w-full rounded-theme border border-theme bg-theme-tertiary px-3 py-2.5 text-theme-primary focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/40';
export function OwnershipModal({
  target,
  token,
  onClose,
}: {
  target: TransferTarget;
  token: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SearchedUser[]>([]);
  const [recipient, setRecipient] = useState<SearchedUser>();
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (recipient || query.trim().length < 2) return;
    let active = true;
    const timer = setTimeout(() => {
      searchUsers(token, query.trim())
        .then(({ users }) => {
          if (!active) return;
          setMatches(users);
          setStatus(users.length ? '' : 'Никого не нашли');
        })
        .catch(() => {
          if (active) setStatus('Не удалось выполнить поиск. Попробуйте ещё раз');
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, token, recipient]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!recipient || !password || busy) return;
    setBusy(true);
    setError('');
    try {
      await changeOwnership(token, {
        action: 'create',
        kind: target.kind,
        id: target.id,
        recipient: recipient.id,
        password,
      });
      useToastStore
        .getState()
        .showToast('Предложение отправлено. Отменить передачу можно в уведомлениях', 'success');
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось передать владение');
      setPassword('');
      setBusy(false);
    }
  }
  return (
    <Modal
      native
      isOpen
      title="Передать владение"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="space-y-5 text-sm text-theme-primary" onSubmit={submit}>
        <p className="break-words font-semibold">
          {target.kind === 'file' ? 'Файл' : 'Папка со всем содержимым'} «{target.name}»
        </p>
        {!recipient ? (
          <div>
            <label>
              Новый владелец
              <input
                className={input}
                value={query}
                autoComplete="off"
                placeholder="Введите хотя бы два символа"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setMatches([]);
                  setStatus(e.target.value.trim().length >= 2 ? 'Ищем…' : '');
                }}
              />
            </label>
            <div role="status" className="mt-2 text-theme-secondary">
              {status}
            </div>
            {matches.map((user) => (
              <button
                type="button"
                className="block w-full break-words rounded-theme p-3 text-left hover:bg-theme-hover"
                key={user.id}
                onClick={() => setRecipient(user)}
              >
                <strong>@{user.username}</strong>{' '}
                {[user.first_name, user.second_name].filter(Boolean).join(' ')}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 rounded-theme bg-theme-tertiary p-3">
              <strong className="break-all">@{recipient.username}</strong>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setRecipient(undefined);
                  setPassword('');
                  setError('');
                }}
              >
                Изменить
              </Button>
            </div>
            <p className="leading-relaxed text-theme-secondary">
              У получателя есть 24 часа на ответ. До этого изменения заблокированы. При отказе или
              по истечении срока объект останется у вас.
            </p>
            <p>
              После принятия вы потеряете доступ. Старые ссылки и общий доступ перестанут
              действовать.
            </p>
            <label className="block">
              Ваш пароль
              <input
                className={input}
                type="password"
                autoComplete="current-password"
                required
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Отмена
          </Button>
          {recipient && (
            <Button type="submit" disabled={!password || busy}>
              {busy ? 'Отправляем…' : 'Предложить передачу'}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
