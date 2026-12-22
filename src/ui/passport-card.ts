import { createWordmark } from './brand';
import { PASSPORT_STAMPS, type Passport } from '../world/passport';

export async function renderPassportCard(passport: Passport, classLine: string, ready: BlobCallback) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return ready(null);

  const maroon = '#881c1c', cream = '#f4ebd9', gold = '#c8a45e';
  ctx.fillStyle = maroon;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.fillStyle = cream;
  ctx.fillRect(30, 30, 1020, 1290);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 3;
  ctx.strokeRect(45, 45, 990, 1260);
  ctx.textAlign = 'center';
  ctx.fillStyle = maroon;
  const logo = createWordmark();
  try { await logo.decode(); } catch { return ready(null); }
  ctx.drawImage(logo, 396, 55, 288, 110);
  ctx.font = 'bold 30px Tahoma, Verdana, sans-serif';
  ctx.fillText('OFFICIAL PASSPORT', 540, 200);
  ctx.fillRect(90, 225, 900, 2);
  ctx.font = 'bold 28px Tahoma, Verdana, sans-serif';
  const stamps = `${passport.count} / ${PASSPORT_STAMPS.length} STAMPS`;
  ctx.fillText(classLine ? `${classLine.toUpperCase()}  ·  ${stamps}` : `${stamps} EARNED`, 540, 273, 900);

  PASSPORT_STAMPS.forEach(([id, title], index) => {
    const earned = passport.has(id);
    const x = index === PASSPORT_STAMPS.length - 1 && PASSPORT_STAMPS.length % 2 === 1 ? 329 : 90 + (index % 2) * 478;
    const y = 298 + Math.floor(index / 2) * 108;
    ctx.fillStyle = earned ? '#f2dfc5' : '#eee4cf';
    ctx.fillRect(x, y, 422, 92);
    ctx.strokeStyle = earned ? maroon : '#9e8f73';
    ctx.setLineDash(earned ? [] : [10, 7]);
    ctx.strokeRect(x, y, 422, 92);
    ctx.setLineDash([]);
    if (earned) {
      ctx.strokeStyle = gold;
      ctx.strokeRect(x + 6, y + 6, 410, 80);
    }
    ctx.fillStyle = earned ? maroon : '#635844';
    ctx.font = 'bold 20px Tahoma, Verdana, sans-serif';
    ctx.fillText(earned ? '✓  EARNED' : 'LOCKED', x + 211, y + 35);
    ctx.font = 'bold 27px Georgia, serif';
    ctx.fillText(title, x + 211, y + 69, 392);
  });

  if (passport.lectureBestMs !== undefined) {
    ctx.fillStyle = maroon;
    ctx.font = 'bold 23px Tahoma, Verdana, sans-serif';
    ctx.fillText(`LECTURE BEST  ${(passport.lectureBestMs / 1000).toFixed(2)}s`, 540, 1192);
  }
  ctx.fillStyle = maroon;
  ctx.fillRect(90, 1210, 900, 2);
  ctx.font = 'bold 26px Tahoma, Verdana, sans-serif';
  ctx.fillText('umasssimulator.com', 540, 1261);

  canvas.toBlob(ready, 'image/png');
}
