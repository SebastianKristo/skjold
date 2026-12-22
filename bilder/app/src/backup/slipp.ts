// Nettleseren gir bare tilgang til elementene mens drop-hendelsen behandles.
export async function lesSlipp(data: DataTransfer): Promise<File[]> {
  const filer: File[] = [];
  const les = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      filer.push(await new Promise<File>((ok, feil) => (entry as FileSystemFileEntry).file(ok, feil)));
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, feil) => reader.readEntries(ok, feil));
        if (!batch.length) break;
        for (const child of batch) await les(child);
      }
    }
  };
  const items = Array.from(data.items || []).filter((i) => i.kind === 'file');
  if (!items.length) return Array.from(data.files);
  const roots = items.map((item) => item.webkitGetAsEntry?.() ?? item.getAsFile());
  for (const root of roots) {
    if (!root) throw new Error('Kunne ikke lese alle filene.');
    if ('isDirectory' in root) await les(root);
    else filer.push(root);
  }
  return filer;
}
