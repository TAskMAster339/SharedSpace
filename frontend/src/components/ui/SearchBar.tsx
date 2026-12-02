import React from 'react';
import { Search } from 'lucide-react';
import { cn } from '../../utils/cn';

interface SearchBarProps {
  placeholder?: string;
  value?: string;
  onChange?: (value: string) => void;
  className?: string;
  inputProps?: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  placeholder = 'Поиск...',
  value,
  onChange,
  className,
  inputProps,
}) => (
  <div className={cn('relative group', className)}>
    <Search
      className="absolute left-3 top-1/2 -translate-y-1/2 text-theme-muted group-hover:text-brand transition-colors"
      size={16}
    />
    <input
      {...inputProps}
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      className={cn(
        'w-full pl-10 pr-4 py-2 rounded-theme text-sm outline-none transition-all',
        'bg-theme-tertiary border-2 border-theme-hover focus:border-brand',
        'text-theme-primary placeholder:text-theme-muted',
        'hover:border-brand/50',
      )}
    />
  </div>
);
