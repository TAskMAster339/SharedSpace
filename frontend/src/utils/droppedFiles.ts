export function hasFiles(data: DataTransfer | null) {
  return (
    !!data &&
    (data.types?.includes('Files') ||
      !!data.files?.length ||
      Array.from(data.items ?? []).some((item) => item.kind === 'file'))
  );
}
export function droppedFiles(data: DataTransfer) {
  const files = Array.from(data.files ?? []);
  if (files.length) return files;
  return Array.from(data.items ?? []).flatMap((item) => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}
