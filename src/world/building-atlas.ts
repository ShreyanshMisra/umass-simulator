import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

// Eight 64 px rows. Each facade cell represents one window bay and one floor.
export function buildingAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const bases = ['#ac6753', '#aeaa97', '#ddd1b4', '#a7644d', '#c5af92', '#9e9687', '#605953', '#928878'];
  for (const [row, base] of bases.entries()) {
    ctx.save();
    ctx.translate(0, row * 64);
    ctx.fillStyle = base; ctx.fillRect(0, 0, 64, 64);
    if ([0, 3].includes(row)) {
      ctx.fillStyle = '#825345';
      for (let y = 0; y < 64; y += 4) {
        ctx.fillRect(0, y, 64, 0.6);
        for (let x = (y % 8 ? 6 : 0); x < 64; x += 12) ctx.fillRect(x, y, 0.8, 4);
      }
    }
    if (row === 1) {
      ctx.fillStyle = '#d5c8ad'; ctx.fillRect(2, 0, 7, 64);
      ctx.fillStyle = '#817b71'; ctx.fillRect(9, 0, 3, 64);
    }
    if (row < 5) {
      const x = row === 3 ? 3 : row === 2 ? 5 : row === 4 ? 19 : 15, y = row === 3 ? 10 : 14;
      const w = 64 - 2*x, h = row === 3 ? 49 : 34;
      ctx.fillStyle = '#ddceac'; ctx.fillRect(x-2,y-2,w+4,h+5);
      const glass = ctx.createLinearGradient(0,y,0,y+h);
      glass.addColorStop(0,row===3?'#e2c087':'#899c9e'); glass.addColorStop(1,row===3?'#876943':'#424846');
      ctx.fillStyle = glass; ctx.fillRect(x,y,w,h);
      ctx.fillStyle = '#554f47'; ctx.fillRect(31,y,2,h); ctx.fillRect(x,y+10,w,2);
      if (row === 3) { ctx.fillStyle='#74463b'; ctx.fillRect(0,5,64,7); }
    } else {
      ctx.fillStyle='rgba(35,30,25,.19)';
      for (let i=0;i<64;i+=row===6?8:16) ctx.fillRect(0,i,64,1);
    }
    ctx.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
