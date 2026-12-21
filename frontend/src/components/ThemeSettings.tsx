import React, { useState } from 'react';
import { FileText, Folder, Image, LockKeyhole, Snowflake } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useToastStore } from '../hooks/useToast';
import { themes, activeTheme, themeAccess } from '../utils/appearance';
import { useWinterMotion } from './WinterScene';

function ThemeSample({ id }: { id: string }) {
  return (
    <span aria-hidden="true" className="theme-sample" data-sample={id}>
      <span className="sample-bar">
        <i />
        <i />
        <i />
      </span>
      <span className="sample-nav">
        <i />
        <i />
        <i />
      </span>
      <span className="sample-files">
        <Folder />
        <Image />
        <FileText />
      </span>
    </span>
  );
}

export function ThemeSettings() {
  const { user, updateProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [motion, toggleMotion] = useWinterMotion();
  const showToast = useToastStore((s) => s.showToast);
  if (!user) return null;
  const current = activeTheme(user);
  async function select(id: string) {
    if (saving || !user || !themeAccess(user, id)) return;
    setSaving(true);
    try {
      await updateProfile({ theme: id });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось сохранить тему', 'error');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="theme-settings">
      <fieldset aria-busy={saving}>
        <legend className="text-xl font-semibold">Темы</legend>
        <p className="mt-1 mb-5 text-sm text-theme-secondary">
          Тема изменится на всех ваших устройствах. Светлый и тёмный режимы можно менять отдельно в
          шапке.
        </p>
        <div className="theme-options">
          {themes.map(({ id, name }) => {
            const access = themeAccess(user, id);
            if (access === undefined) return null;
            return (
              <div key={id} className="theme-option">
                <label>
                  <ThemeSample id={id} />
                  <span className="theme-title">
                    <input
                      type="radio"
                      name="appearance"
                      value={id}
                      checked={id === current}
                      disabled={!access}
                      onChange={() => void select(id)}
                    />
                    <span>{name}</span>
                    {!access && <LockKeyhole size={15} aria-hidden="true" />}
                  </span>
                </label>
                {!access && (
                  <Link className="theme-unlock" to="/subscription">
                    О подписке Premium
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
      <div role="status" className="mt-2 text-sm text-theme-secondary">
        {saving ? 'Сохраняем тему…' : ''}
      </div>
      {current === 'winter' && (
        <div className="winter-motion mt-5">
          <label className="flex min-h-12 cursor-pointer items-center gap-3">
            <Snowflake size={20} className="text-brand" />
            Анимация снега на этом устройстве
            <input
              type="checkbox"
              className="ml-auto size-5 shrink-0"
              checked={motion}
              onChange={toggleMotion}
            />
          </label>
          <p className="text-sm text-theme-secondary">
            Анимация отключена в настройках устройства.
          </p>
        </div>
      )}
    </div>
  );
}
