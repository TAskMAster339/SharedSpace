import React, { useRef } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../utils/cn';

interface SearchBarProps {
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  onSearch?: () => void;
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
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        className="w-full pl-10 pr-10 py-2 rounded-theme text-sm outline-none transition-colors bg-theme-tertiary border-2 border-theme-hover focus:border-brand text-theme-primary placeholder:text-theme-muted hover:border-brand/50"
      />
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
