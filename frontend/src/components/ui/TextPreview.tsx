import React, { useEffect, useState } from 'react';

interface TextPreviewProps {
  url: string;
  filename: string;
}

export function TextPreview({ url, filename }: TextPreviewProps) {
  const [text, setText] = useState('');
  const [more, setMore] = useState<() => void>();
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setText('');
    setStatus('loading');
    setMore(undefined);
    let resume: (() => void) | undefined;

    function waitForMore() {
      return new Promise<void>((resolve) => {
        resume = resolve;
        setMore(() => resolve);
      });
    }

    async function read() {
      const response = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
      if (!response.ok || !response.body) throw new Error('Файл недоступен');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let part = '';
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (signal.aborted) return;
        if (done || part.length >= 256 * 1024) {
          const chunk = part + (done ? decoder.decode() : '');
          setText((previous) => previous + chunk);
          if (done) {
            setStatus('done');
            return;
          }
          part = '';
          await waitForMore();
          if (signal.aborted) return;
        }
        part += decoder.decode(value, { stream: true });
      }
    }
    read().catch(() => {
      if (!signal.aborted) setStatus('error');
    });
    return () => {
      controller.abort();
      resume?.();
    };
  }, [url]);

  return (
    <section
      aria-label={filename}
      tabIndex={0}
      className="text-file-preview h-[70vh] overflow-auto rounded-theme p-4"
    >
      <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm leading-relaxed">
        {text}
      </pre>
      {status === 'done' && !text && <p>Файл пуст</p>}
      {status === 'error' && <p role="alert">Не удалось прочитать файл. Попробуйте скачать его.</p>}
      {status === 'loading' &&
        (more ? (
          <button
            type="button"
            className="mt-4 rounded-theme border border-theme px-4 py-3"
            onClick={() => {
              setMore(undefined);
              more();
            }}
          >
            Показать ещё
          </button>
        ) : (
          <p role="status">Загрузка текста…</p>
        ))}
    </section>
  );
}
