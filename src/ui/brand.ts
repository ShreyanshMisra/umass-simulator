export function createWordmark() {
  const image = new Image();
  image.src = new URL('../../public/pixel-wordmark.webp', import.meta.url).href;
  image.alt = 'UMass Simulator';
  return image;
}
