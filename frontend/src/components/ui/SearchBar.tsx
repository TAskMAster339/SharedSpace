import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../utils/cn';

interface SearchBarProps {
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  onSearch?: () => void;
  shortcut?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
  inputProps?: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  placeholder = 'Поиск...',
  value,
  onChange,
  onSearch,
  inputRef,
  shortcut,
  className,
  inputProps,
}) => {
  const fallback = useRef<HTMLInputElement>(null);
  const input = inputRef || fallback;
  return (
    <div className={cn('relative group', className)}>
      <button
        type="button"
        aria-label="Открыть поиск"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          input.current?.focus();
          onSearch?.();
        }}
        className="absolute inset-y-0 left-0 grid w-10 place-items-center rounded-theme text-theme-muted hover:text-brand focus-visible:outline-brand"
      >
        <Search size={16} aria-hidden="true" />
      </button>
      <input
        {...inputProps}
        ref={input}
        type="search"
        name="q"
        autoComplete="off"
        data-1p-ignore=""
        data-lpignore="true"
        data-bwignore=""
        placeholder={shortcut ? '' : placeholder}
        title={inputProps?.title ?? placeholder}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        className={cn(
          'w-full pl-10 pr-10 py-2 rounded-theme text-sm outline-none transition-colors bg-theme-tertiary border-2 border-theme-hover focus:border-brand text-theme-primary placeholder:text-theme-muted hover:border-brand/50',
        )}
      />
      {shortcut && !value && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-10 right-3 hidden min-w-0 items-center gap-1.5 whitespace-nowrap text-sm text-theme-muted md:flex"
        >
          <span>Нажмите</span>
          <kbd className="flex shrink-0 items-center gap-1">
            {shortcut.split(' ').map((key) => (
              <span
                key={key}
                className="grid h-[22px] min-w-[22px] place-items-center rounded-theme border border-theme bg-theme-secondary px-1 font-sans text-xs font-medium text-theme-secondary shadow-[0_1px_0_var(--border)]"
              >
                {key}
              </span>
            ))}
          </kbd>
          <span className="truncate">для поиска</span>
        </span>
      )}
      {!!value && (
        <button
          type="button"
          aria-label="Очистить поиск"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onChange?.('');
            input.current?.focus();
          }}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-theme text-theme-muted hover:text-theme-primary focus-visible:outline-brand"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
