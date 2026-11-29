import React, { useEffect, useRef, useState } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { AnnotationMode, getDocument, PDFWorker } from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

export default function AdminPdfPreview({ data }: { data: ArrayBuffer }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [drawnPage, setDrawnPage] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let port: Worker | undefined;
    let worker: PDFWorker | undefined;
    let loading: PDFDocumentLoadingTask | undefined;
    async function open() {
      port = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), {
        type: 'module',
      });
      worker = PDFWorker.create({ port });
      loading = getDocument({
        data: data.slice(0),
        worker,
        maxImageSize: 16777216,
        useWasm: false,
        enableXfa: false,
      });
      const result = await loading.promise;
      if (active) setDocument(result);
    }
    open().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      void Promise.resolve(loading?.destroy())
        .catch(() => {})
        .finally(() => {
          worker?.destroy();
          port?.terminate();
        });
    };
  }, [data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !document) return;
    let active = true;
    let rendering: RenderTask | undefined;
    async function draw(pdf: PDFDocumentProxy, target: HTMLCanvasElement) {
      const sheet = await pdf.getPage(page);
      if (!active) return;
      const natural = sheet.getViewport({ scale: 1 });
      const scale = Math.min(2, 1100 / natural.width, 1500 / natural.height);
      const viewport = sheet.getViewport({ scale });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      rendering = sheet.render({
        canvas: target,
        viewport,
        annotationMode: AnnotationMode.DISABLE,
      });
      await rendering.promise;
      if (active) setDrawnPage(page);
    }
    draw(document, canvas).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      rendering?.cancel();
    };
  }, [document, page]);

  if (failed) {
    return (
      <Text size="sm" c="dimmed">
        Предпросмотр PDF недоступен. Файл можно скачать.
      </Text>
    );
  }
  return (
    <div className="space-y-2">
      {document && document.numPages > 1 && (
        <Group justify="space-between" component="nav" aria-label="Страницы PDF">
          <Button
            variant="default"
            size="compact-sm"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Назад
          </Button>
          <Text size="sm">
            {page} / {document.numPages}
          </Text>
          <Button
            variant="default"
            size="compact-sm"
            disabled={page === document.numPages}
            onClick={() => setPage(page + 1)}
          >
            Дальше
          </Button>
        </Group>
      )}
      {drawnPage !== page && (
        <Text role="status" size="sm" c="dimmed">
          Загрузка страницы PDF…
        </Text>
      )}
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Страница ${page} PDF`}
        className="mx-auto h-auto max-w-full"
        hidden={drawnPage !== page}
      />
    </div>
  );
}
