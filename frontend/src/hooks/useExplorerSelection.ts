import { useEffect, useRef, useState } from 'react';

export function useExplorerSelection(scope: string, keys: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);

  function clear() {
    anchor.current = null;
    setSelected(new Set());
  }

  useEffect(() => {
    anchor.current = null;
    setFocused(null);
    setSelected(new Set());
  }, [scope]);

  function select(key: string, range = false, toggle = false) {
    setFocused(key);
    const start = anchor.current === null ? -1 : keys.indexOf(anchor.current);
    const end = keys.indexOf(key);
    if (range && start !== -1 && end !== -1) {
      const span = keys.slice(Math.min(start, end), Math.max(start, end) + 1);
      setSelected((previous) => new Set(toggle ? [...previous, ...span] : span));
      return;
    }
    anchor.current = key;
    setSelected((previous) => {
      if (!toggle) return new Set([key]);
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function replace(keysToSelect: string[]) {
    anchor.current = keysToSelect[0] ?? null;
    setFocused(anchor.current);
    setSelected(new Set(keysToSelect));
  }

  return { selected, focused, setSelected, select, replace, clear };
}
