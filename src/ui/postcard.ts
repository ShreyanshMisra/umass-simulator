import { createWordmark } from './brand';

/** Frames a snapshot as a "Greetings from Amherst" card with the place, the date and your class. */
export async function drawPostcard(photo: HTMLCanvasElement, place: string, classLine: string, date = new Date()): Promise<HTMLCanvasElement | undefined> {
  // Copy the frame before anything is awaited: the WebGL buffer is cleared after this task.
  const card = document.createElement('canvas');
  const unit = Math.max(1, Math.min(photo.width / 1280, photo.height / 720) * 1.2, Math.min(photo.width, photo.height) / 620);
  const border = Math.round(15 * unit), caption = Math.round(46 * unit);
  card.width = photo.width + border * 2;
  card.height = photo.height + border + caption;
  const ctx = card.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#f4ebd9';
  ctx.fillRect(0, 0, card.width, card.height);
  ctx.drawImage(photo, border, border);
  ctx.strokeStyle = '#881c1c';
  ctx.lineWidth = Math.max(1, Math.round(1.5 * unit));
  ctx.strokeRect(border - ctx.lineWidth, border - ctx.lineWidth, photo.width + ctx.lineWidth * 2, photo.height + ctx.lineWidth * 2);

  const logo = createWordmark();
  try { await logo.decode(); } catch { return; }

  // Hand-lettered greeting, cream on a maroon drop shadow so it reads on sky, brick or snow.
  function letter(text: string, x: number, y: number, size: number, font: string) {
    ctx!.font = `italic bold ${Math.round(size)}px ${font}`;
    ctx!.lineJoin = 'round';
    ctx!.lineWidth = size * 0.17;
    ctx!.strokeStyle = '#5a0f12';
    ctx!.strokeText(text, x + size * 0.035, y + size * 0.045);
    ctx!.fillStyle = '#f8efd9';
    ctx!.fillText(text, x, y);
  }
  const left = border + 20 * unit, top = border + 40 * unit;
  letter('Greetings from', left, top, 23 * unit, 'Georgia, serif');
  letter('Amherst', left - 2 * unit, top + 56 * unit, 62 * unit, 'Georgia, serif');

  const middle = border + photo.height + caption / 2, right = card.width - border;
  const logoHeight = 30 * unit, logoWidth = logoHeight * logo.naturalWidth / logo.naturalHeight;
  ctx.drawImage(logo, right - logoWidth, middle - logoHeight / 2, logoWidth, logoHeight);
  const room = right - logoWidth - border - 12 * unit;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#881c1c';
  ctx.font = `bold ${Math.round(16 * unit)}px Georgia, serif`;
  ctx.fillText(place, border, middle - 8 * unit, room);
  ctx.fillStyle = '#53493a';
  ctx.font = `${Math.round(11.5 * unit)}px Tahoma, Verdana, sans-serif`;
  const day = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  ctx.fillText([day, classLine].filter(Boolean).join(' · '), border, middle + 10 * unit, room);
  return card;
}
