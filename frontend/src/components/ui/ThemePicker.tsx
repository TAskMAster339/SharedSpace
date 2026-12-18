import React from 'react';
import { MoonStar, Sun, Monitor } from 'lucide-react';
import { useTheme, ThemeChoice } from '../../hooks/useTheme';
export function ThemePicker({ onSelect }: { onSelect?: (mode: ThemeChoice) => void }) {
  const { mode, setChoice } = useTheme();
  const Icon = mode === 'light' ? Sun : mode === 'dark' ? MoonStar : Monitor;
  return (
    <label className="relative grid size-9 shrink-0 place-items-center rounded-theme text-theme-secondary hover:bg-theme-hover focus-within:ring-2 focus-within:ring-brand">
      <Icon size={20} aria-hidden="true" />
      <select
        aria-label="Тема оформления"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
        value={mode}
        onChange={(e) => (onSelect ?? setChoice)(e.target.value as ThemeChoice)}
      >
        <option value="system">Системная</option>
        <option value="light">Светлая</option>
        <option value="dark">Тёмная</option>
      </select>
    </label>
  );
}
