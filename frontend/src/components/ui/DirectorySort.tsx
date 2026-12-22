import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, RotateCcw } from 'lucide-react';
import { ContextMenu } from './ContextMenu';
import { cn } from '../../utils/cn';
import { formatDate } from '../../utils/format';

import type { DirectorySortState, SortField } from '../../store/directoryStore';
export type { DirectorySortState, SortField } from '../../store/directoryStore';
export const directoryColumns = 'directory-table-row';
const fields: { field: SortField; label: string }[] = [
  { field: 'name', label: 'Имя' },
  { field: 'updated_at', label: 'Дата изменения' },
  { field: 'created_at', label: 'Дата создания' },
  { field: 'size', label: 'Объём' },
];
export function nextSort(state: DirectorySortState, field: SortField): DirectorySortState {
  return state.field !== field
    ? { field, order: 'asc' }
    : state.order === 'asc'
      ? { field, order: 'desc' }
      : { field: null, order: 'asc' };
}
export const DirectorySortHeaders: React.FC<{
  value: DirectorySortState;
  onChange: (value: DirectorySortState) => void;
}> = ({ value, onChange }) => (
  <div
    className={cn(
      'directory-table-header text-xs font-medium text-theme-secondary',
      directoryColumns,
    )}
    aria-label="Сортировка списка"
  >
    {fields.map(({ field, label }) => {
      const Icon =
        value.field === field ? (value.order === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
      return (
        <button
          type="button"
          key={field}
          aria-pressed={value.field === field}
          title="По возрастанию → по убыванию → по умолчанию"
          aria-label={`${label}: ${value.field === field ? (value.order === 'asc' ? 'по возрастанию' : 'по убыванию') : 'по умолчанию'}`}
          onClick={() => onChange(nextSort(value, field))}
          className={cn(
            'directory-table-heading group inline-flex items-center gap-1.5 min-w-0 py-2 text-left rounded-theme hover:text-theme-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand',
            field === 'name' && 'directory-table-name-heading',
            field === 'updated_at' && 'directory-table-modified',
            field === 'created_at' && 'directory-table-created',
            field === 'size' && 'justify-end directory-table-size-heading',
            value.field === field && 'text-brand',
          )}
        >
          <span>{label}</span>
          <Icon
            size={13}
            aria-hidden="true"
            className={cn(
              'shrink-0',
              value.field !== field &&
                'opacity-40 group-hover:opacity-100 group-focus-visible:opacity-100',
            )}
          />
        </button>
      );
    })}
    <span aria-hidden="true" />
  </div>
);
export const DirectorySortMenu: React.FC<{
  value: DirectorySortState;
  onChange: (value: DirectorySortState) => void;
  className?: string;
}> = ({ value, onChange, className }) => {
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const label = fields.find(({ field }) => field === value.field)?.label || 'Сортировка';
  const Icon = !value.field ? ArrowUpDown : value.order === 'asc' ? ArrowUp : ArrowDown;
  const close = () => setPosition(null);
  const choose = (next: DirectorySortState) => {
    onChange(next);
    close();
    trigger.current?.focus({ preventScroll: true });
  };
  const open = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (rect) setPosition({ x: rect.right - 240, y: rect.bottom + 8 });
  };
  return (
    <div className={cn('inline-flex min-w-0', className)}>
      <button
        ref={trigger}
        type="button"
        aria-label={`Сортировка: ${value.field ? `${label}, ${value.order === 'asc' ? 'по возрастанию' : 'по убыванию'}` : 'по умолчанию'}`}
        title={`Сортировка: ${value.field ? `${label}, ${value.order === 'asc' ? 'по возрастанию' : 'по убыванию'}` : 'по умолчанию'}`}
        aria-haspopup="menu"
        aria-expanded={!!position}
        onClick={() => (position ? close() : open())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open();
          }
        }}
        className={cn(
          'snow-button grid size-9 place-items-center rounded-theme border border-theme bg-theme-secondary transition-colors hover:border-brand hover:bg-theme-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand max-md:size-11',
          value.field
            ? 'border-brand bg-brand-light text-brand'
            : 'text-theme-secondary hover:text-theme-primary',
        )}
      >
        <Icon
          size={18}
          aria-hidden="true"
          className={cn('shrink-0', value.field && 'text-brand')}
        />
      </button>
      <ContextMenu
        isOpen={!!position}
        onClose={close}
        position={position}
        width={240}
        trigger={trigger.current}
      >
        <DirectorySortMenuItems value={value} onChange={choose} />
      </ContextMenu>
    </div>
  );
};
export const DirectorySortMenuItems: React.FC<{
  value: DirectorySortState;
  onChange: (value: DirectorySortState) => void;
}> = ({ value, onChange }) => {
  const optionClass =
    'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-theme-secondary hover:bg-theme-hover hover:text-theme-primary focus-visible:bg-theme-hover focus-visible:outline-none max-sm:min-h-11';
  return (
    <div className="py-1.5">
      <p className="px-4 pb-1 pt-2 text-xs font-medium text-theme-muted">Сортировать по</p>
      {fields.map(({ field, label: fieldLabel }) => (
        <button
          key={field}
          type="button"
          role="menuitemradio"
          aria-checked={value.field === field}
          className={cn(optionClass, value.field === field && 'text-brand')}
          onClick={() => onChange({ field, order: value.field === field ? value.order : 'asc' })}
        >
          <span className="flex-1">{fieldLabel}</span>
          {value.field === field && <Check size={16} aria-hidden="true" />}
        </button>
      ))}
      <div role="separator" className="my-1.5 border-t border-theme" />
      {(['asc', 'desc'] as const).map((order) => {
        const Direction = order === 'asc' ? ArrowUp : ArrowDown;
        return (
          <button
            key={order}
            type="button"
            role="menuitemradio"
            aria-checked={!!value.field && value.order === order}
            className={optionClass}
            onClick={() => onChange({ field: value.field || 'name', order })}
          >
            <Direction size={16} aria-hidden="true" />
            <span className="flex-1">{order === 'asc' ? 'По возрастанию' : 'По убыванию'}</span>
            {value.field && value.order === order && (
              <Check size={16} aria-hidden="true" className="text-brand" />
            )}
          </button>
        );
      })}
      <div role="separator" className="my-1.5 border-t border-theme" />
      <button
        type="button"
        role="menuitemradio"
        aria-checked={!value.field}
        className={optionClass}
        onClick={() => onChange({ field: null, order: 'asc' })}
      >
        <RotateCcw size={15} aria-hidden="true" />
        <span className="flex-1">По умолчанию</span>
        {!value.field && <Check size={16} aria-hidden="true" className="text-brand" />}
      </button>
    </div>
  );
};
export interface RowDates {
  createdAt: string;
  updatedAt: string;
}
export const DirectoryRowMetadata: React.FC<RowDates & { size: string }> = ({
  createdAt,
  updatedAt,
  size,
}) => (
  <>
    {[updatedAt, createdAt].map((date, index) => (
      <time
        key={index}
        dateTime={date}
        title={new Date(date).toLocaleString('ru-RU')}
        className={cn(
          'text-xs text-theme-secondary tabular-nums whitespace-nowrap',
          index === 0 ? 'directory-table-modified' : 'directory-table-created',
        )}
      >
        {formatDate(date)}
      </time>
    ))}
    <span
      className="directory-table-size text-right text-xs text-theme-secondary tabular-nums whitespace-nowrap"
      title={size}
    >
      {size}
    </span>
  </>
);
