import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import { parseSearch } from '../api/search';
import { useExplorerDesktop } from './useExplorerDesktop';
import type { useExplorerSelection } from './useExplorerSelection';

export const useDirectoryQuery = create(() => ({ path: '', query: '' }));

export function filenameMatcher(raw: string) {
  const { text, type } = parseSearch(raw);
  const length = Array.from(text).length;
  if ((type !== 'all' && type !== 'files') || length < 2 || length > 128) return;
  const parts = Array.from(text.toLowerCase());
  const pattern: (string | null)[] = [];
  let wildcard = false;
  for (let i = 0; i < parts.length; i++) {
    const c = parts[i];
    if (c === '\\' && i + 1 < parts.length && '*?\\'.includes(parts[i + 1]))
      pattern.push(parts[++i]);
    else if (c === '*') {
      wildcard = true;
      pattern.push(null);
    } else if (c === '?') {
      wildcard = true;
      pattern.push('');
    } else pattern.push(c);
  }
  if (!wildcard) {
    const literal = pattern.join('');
    return (name: string) => name.toLowerCase().includes(literal);
  }
  return (name: string) => {
    const chars = Array.from(name.toLowerCase());
    let i = 0,
      j = 0,
      star = -1,
      retry = 0;
    while (i < chars.length) {
      if (pattern[j] === null) {
        star = j++;
        retry = i;
      } else if (pattern[j] === '' || pattern[j] === chars[i]) {
        i++;
        j++;
      } else if (star >= 0) {
        j = star + 1;
        i = ++retry;
      } else return false;
    }
    while (pattern[j] === null) j++;
    return j === pattern.length;
  };
}

export function useDirectorySearch(
  path: string,
  files: { id: string; filename: string }[],
  selection: ReturnType<typeof useExplorerSelection>,
  cursor: string | undefined,
  loadMore: () => Promise<boolean>,
  busy: boolean,
) {
  const desktop = useExplorerDesktop();
  const query = useDirectoryQuery((s) => (desktop && s.path === path ? s.query : ''));
  const match = useMemo(() => filenameMatcher(query), [query]);
  const keys = useMemo(
    () => (match ? files.filter((f) => match(f.filename)).map((f) => 'file:' + f.id) : []),
    [files, match],
  );
  const { selected, setSelected } = selection;
  const original = useRef<{ path: string; selection: Set<string> }>();
  const last = useRef('');
  const attempted = useRef('');
  useEffect(() => {
    if (!match || !cursor) {
      attempted.current = '';
      return;
    }
    const request = JSON.stringify([path, query, cursor]);
    if (busy || attempted.current === request) return;
    const timer = setTimeout(() => {
      attempted.current = request;
      void loadMore();
    }, 250);
    return () => clearTimeout(timer);
  }, [path, query, cursor, match, busy, loadMore]);
  useEffect(() => {
    if (original.current?.path !== path) original.current = undefined;
    const signature = JSON.stringify([path, query, keys]);
    if (last.current === signature) return;
    last.current = signature;
    if (keys.length > 1) {
      original.current ??= { path, selection: selected };
      setSelected(new Set(keys));
    } else if (original.current) {
      setSelected(original.current.selection);
      original.current = undefined;
    }
    if (keys.length === 1) {
      const frame = requestAnimationFrame(() =>
        document.querySelector('[data-explorer-match]')?.scrollIntoView?.({ block: 'nearest' }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [keys, query, path, selected, setSelected]);
  return keys.length === 1 ? keys[0] : undefined;
}
