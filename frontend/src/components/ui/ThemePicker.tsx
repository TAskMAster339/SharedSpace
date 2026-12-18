import React from 'react';
import { MoonStar, Sun, Monitor } from 'lucide-react';
import { useTheme, ThemeChoice } from '../../hooks/useTheme';

const themes = {
  system: { icon: Monitor, name: 'Системная', next: 'light' },
  light: { icon: Sun, name: 'Светлая', next: 'dark' },
  dark: { icon: MoonStar, name: 'Тёмная', next: 'system' },
} as const;

export function ThemePicker({ onSelect }: { onSelect?: (mode: ThemeChoice) => void }) {
  const { mode, setChoice } = useTheme();
  const { icon: Icon, name, next } = themes[mode];
  const label = name + ' тема. Переключить на «' + themes[next].name + '»';

  return (
    <button
      type="button"
      className="grid size-9 shrink-0 place-items-center rounded-theme text-theme-secondary hover:bg-theme-hover focus-visible:ring-2 focus-visible:ring-brand"
      title={label}
      aria-label={label}
      onClick={() => (onSelect ?? setChoice)(next)}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}
