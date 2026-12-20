import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../hooks/useToast';
import { Card, CardTitle } from './ui/Card';

const groups = [
  [
    'Совместная работа',
    {
      invite: 'Приглашения в папки',
      session: 'Совместные сеансы',
      accepted: 'Приглашение принято',
      declined: 'Приглашение отклонено',
      role: 'Изменение роли',
      removed: 'Отзыв доступа',
    },
  ],
  ['Мои файлы', { edit: 'Изменение документа', rename: 'Переименование', delete: 'Удаление' }],
  ['Безопасность', { login: 'Вход по паролю' }],
] as const;
type Preferences = {
  app: Record<string, boolean>;
  email: Record<string, boolean>;
  toasts: boolean;
};
const path = '/notifications/settings';
export function NotificationSettings() {
  const token = useAuthStore((s) => s.accessToken);
  const [prefs, setPrefs] = useState<Preferences>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!token || saving) return;
    let active = true;
    function reload() {
      setFailed(false);
      apiRequest<Preferences>(path, { token: token ?? undefined })
        .then((p) => {
          if (active) setPrefs(p);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    }
    reload();
    window.addEventListener('preferences', reload);
    return () => {
      active = false;
      window.removeEventListener('preferences', reload);
    };
  }, [token, retry, saving]);
  async function save(next: Preferences) {
    if (!token || saving) return;
    setSaving(true);
    setPrefs(next);
    try {
      await apiRequest(path, { token, method: 'PUT', body: JSON.stringify(next) });
    } catch {
      setPrefs(prefs);
      useToastStore.getState().showToast('Не удалось сохранить настройки уведомлений', 'error');
    } finally {
      setSaving(false);
    }
  }
  if (failed)
    return (
      <button className="p-4 text-brand" onClick={() => setRetry((x) => x + 1)}>
        Не удалось загрузить настройки. Повторить
      </button>
    );
  if (!prefs) return <p>Загрузка…</p>;
  const channels = ['app', 'email'] as const;
  const row =
    'grid grid-cols-[1fr_4rem_4rem] sm:grid-cols-[1fr_6rem_6rem] items-center gap-1 py-3 text-sm';
  return (
    <Card>
      <CardTitle>Уведомления</CardTitle>
      <p className="mt-2 text-sm text-theme-secondary">
        Выберите, какие события попадут в центр уведомлений и какие письма вы хотите получать.
      </p>
      <fieldset disabled={saving} className="min-w-0">
        <label className="my-4 flex items-center justify-between gap-4 border-y border-theme py-4 text-sm">
          <span>
            Всплывающие уведомления
            <span className="block text-xs text-theme-secondary">
              Можно отключить, сохранив историю и счётчик.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="size-5 shrink-0 accent-brand"
            checked={prefs.toasts}
            onChange={() => void save({ ...prefs, toasts: !prefs.toasts })}
          />
        </label>
        <div className={row}>
          <span className="font-medium">Все события</span>
          {channels.map((key, i) => {
            const values = Object.values(prefs[key]);
            const all = values.every(Boolean);
            return (
              <label key={key} className="flex flex-col items-center gap-2 text-xs">
                <span>{i ? 'Почта' : 'На сайте'}</span>
                <input
                  className="size-5 accent-brand"
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = !all && values.some(Boolean);
                  }}
                  checked={all}
                  onChange={() =>
                    void save({
                      ...prefs,
                      [key]: Object.fromEntries(Object.keys(prefs[key]).map((k) => [k, !all])),
                    })
                  }
                />
              </label>
            );
          })}
        </div>
        {groups.map(([group, items]) => (
          <div key={group}>
            <h3 className="border-b border-theme py-3 font-semibold">{group}</h3>
            {Object.entries(items).map(([k, label]) => (
              <div key={k} className={row}>
                <span>{label}</span>
                {channels.map((key, i) => (
                  <input
                    key={key}
                    type="checkbox"
                    aria-label={label + (i ? ', почта' : ', на сайте')}
                    className="size-5 justify-self-center accent-brand"
                    checked={prefs[key][k]}
                    onChange={() =>
                      void save({ ...prefs, [key]: { ...prefs[key], [k]: !prefs[key][k] } })
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        ))}
      </fieldset>
      <p className="mt-3 text-xs text-theme-secondary">
        Письма для подтверждения адреса и восстановления пароля приходят независимо от этих
        настроек.
      </p>
    </Card>
  );
}
