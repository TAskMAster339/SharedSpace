import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button, Group, Modal, Text } from '@mantine/core';
import { Download } from 'lucide-react';
import { DirectoryEntry } from '../../api/admin';
import { AudioPreview } from '../../components/ui/AudioPreview';
import { formatFileSize } from '../../utils/format';
import { QueryStatus, useAdminQuery } from './shared';

interface PreviewSource {
  url: string;
  filename: string;
  mime_type: string;
  size: string;
}

const AdminPdfPreview = lazy(() => import('./AdminPdfPreview'));

const textLimit = 1024 * 1024;
const pdfLimit = 32 * 1024 * 1024;

function previewKind({ filename, mime_type: mime, size }: PreviewSource) {
  const extension = filename.split('.').pop()?.toLowerCase();
  if (extension === 'docx') return 'docx';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf' || extension === 'pdf') {
    return Number(size) <= pdfLimit ? 'pdf' : 'unsupported';
  }
  if (
    mime.startsWith('text/') ||
    /^(json|xml|yaml|yml|js|ts|jsx|tsx|css|md|csv|txt|log|html|htm|py|go|sh)$/.test(extension ?? '')
  ) {
    return Number(size) <= textLimit ? 'text' : 'unsupported';
  }
  return 'unsupported';
}

async function loadLimited(url: string, limit: number, signal: AbortSignal) {
  const response = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!response.ok || !response.body) throw new Error('Файл недоступен');
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new Blob(parts);
      bytes += value.byteLength;
      if (bytes > limit) throw new Error('Файл слишком большой для предпросмотра');
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function PreviewBody({ source }: { source: PreviewSource }) {
  const kind = previewKind(source);
  const docx = useRef<HTMLElement>(null);
  const [text, setText] = useState<string>();
  const [pdf, setPDF] = useState<ArrayBuffer>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const fail = () => setFailed(true);

  useEffect(() => {
    if (kind !== 'docx' && kind !== 'pdf' && kind !== 'text') return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (kind === 'docx') {
        const { loadDocxReader, maxReaderSize } = await import('../../utils/loadDocxReader');
        if (Number(source.size) > maxReaderSize) throw new Error('Документ слишком большой');
        const html = await loadDocxReader(source.url, signal);
        const { sanitizeDocxMarkup } = await import('../../utils/docxReaderMarkup');
        const markup = await sanitizeDocxMarkup(html);
        if (!signal.aborted) docx.current?.replaceChildren(markup);
      } else {
        const blob = await loadLimited(source.url, kind === 'pdf' ? pdfLimit : textLimit, signal);
        if (kind === 'pdf') {
          const signature = await blob.slice(0, 5).text();
          if (signature !== '%PDF-') throw new Error('Некорректный PDF');
          const data = await blob.arrayBuffer();
          if (!signal.aborted) setPDF(data);
        } else {
          const content = await blob.text();
          if (!signal.aborted) setText(content);
        }
      }
      if (!signal.aborted) setReady(true);
    }
    load().catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
    };
  }, [kind, source.size, source.url]);

  if (failed || kind === 'unsupported') {
    return (
      <p className="rounded-theme border border-theme p-4 text-sm text-theme-secondary">
        Предпросмотр недоступен. Файл можно скачать.
      </p>
    );
  }
  if (kind === 'image') {
    return (
      <img
        src={source.url}
        alt={source.filename}
        referrerPolicy="no-referrer"
        onError={fail}
        className="mx-auto max-h-[65dvh] w-auto max-w-full rounded-theme object-contain"
      />
    );
  }
  if (kind === 'video') {
    return (
      <video
        src={source.url}
        controls
        preload="metadata"
        onError={fail}
        aria-label={source.filename}
        className="mx-auto max-h-[65dvh] w-full rounded-theme bg-theme-tertiary"
      />
    );
  }
  if (kind === 'audio') return <AudioPreview name={source.filename} localSrc={source.url} />;
  return (
    <div className="max-h-[65dvh] overflow-auto rounded-theme border border-theme bg-theme-tertiary p-3">
      {!ready && (
        <p role="status" className="text-sm text-theme-secondary">
          Загрузка файла…
        </p>
      )}
      {kind === 'text' && ready && (
        <pre className="whitespace-pre-wrap break-words text-sm">{text || 'Файл пуст'}</pre>
      )}
      {kind === 'docx' && (
        <article
          ref={docx}
          aria-label="Содержимое документа"
          className="docx-reader mx-auto max-w-[64ch]"
        />
      )}
      {pdf && (
        <Suspense
          fallback={
            <Text role="status" size="sm" c="dimmed">
              Загрузка просмотрщика PDF…
            </Text>
          }
        >
          <AdminPdfPreview data={pdf} />
        </Suspense>
      )}
    </div>
  );
}

export function AdminFilePreview({
  file,
  owner,
  directory,
  mode,
  onClose,
}: {
  file: DirectoryEntry;
  owner: string;
  directory: string;
  mode?: string;
  onClose: () => void;
}) {
  const query = new URLSearchParams({
    directory_id: directory,
    ...(mode ? { mode } : {}),
  }).toString();
  const { data, error, reload } = useAdminQuery<PreviewSource>(
    `/users/${owner}/files/${file.id}/content`,
    query,
  );
  return (
    <Modal
      opened
      onClose={onClose}
      closeButtonProps={{ 'aria-label': 'Закрыть просмотр' }}
      title={<span className="break-all font-semibold">{data?.filename ?? file.name}</span>}
      size="xl"
    >
      {!data ? (
        <QueryStatus error={error} retry={reload} />
      ) : (
        <div className="space-y-3">
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {formatFileSize(Number(data.size))}
            </Text>
            <Button
              component="a"
              href={data.url}
              referrerPolicy="no-referrer"
              variant="default"
              size="compact-sm"
              leftSection={<Download size={16} aria-hidden="true" />}
            >
              Скачать файл
            </Button>
          </Group>
          <PreviewBody key={data.url} source={data} />
        </div>
      )}
    </Modal>
  );
}
