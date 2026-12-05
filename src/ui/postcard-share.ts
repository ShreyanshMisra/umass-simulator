/**
 * Postcard delivery: native share sheet on phones, long-press preview when sharing is blocked
 * (Instagram / TikTok WebViews), plain download on desktop.
 */
export async function deliverPostcard(blob: Blob, filename: string, container: HTMLElement, title = 'UMass Simulator postcard') {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (!touch) {
    download(blob, filename);
    return;
  }
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({ files: [file], title });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }
  showPreview(blob, container, title);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showPreview(blob: Blob, container: HTMLElement, title: string) {
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement('dialog');
  dialog.className = 'postcard-preview';
  dialog.setAttribute('aria-label', title);
  const img = document.createElement('img');
  img.src = url;
  img.alt = title;
  const note = document.createElement('span');
  note.textContent = 'Long-press photo to save';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  dialog.append(img, note, close);
  container.append(dialog);
  const done = () => {
    if (dialog.open) dialog.close();
    dialog.remove();
    URL.revokeObjectURL(url);
  };
  close.onclick = done;
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    done();
  });
  dialog.showModal();
}
