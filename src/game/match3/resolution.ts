const MAX_RENDER_SCALE = 2;

/**
 * How many canvas pixels to draw per game unit. Phones pack 2-3 physical pixels into each CSS pixel,
 * so a 1:1 canvas is stretched and looks soft. The cap keeps fill cost reasonable on older devices.
 */
export function renderScaleFor(viewportWidth: number, pixelRatio: number, gameWidth: number) {
  const displayedWidth = Math.min(viewportWidth, gameWidth);
  const scale = (displayedWidth * pixelRatio) / gameWidth;
  return Number.isFinite(scale) ? Math.min(MAX_RENDER_SCALE, Math.max(1, scale)) : 1;
}

/** Halve repeatedly before the final resize; one large jump skips source pixels and leaves jagged facets. */
export function downscaleTile(source: CanvasImageSource, x: number, y: number, size: number, targetSize: number) {
  let current = drawTile(source, x, y, size, Math.max(targetSize, Math.ceil(size / 2)));
  while (current.width > targetSize) {
    current = drawTile(current, 0, 0, current.width, Math.max(targetSize, Math.ceil(current.width / 2)));
  }
  return current;
}

function drawTile(source: CanvasImageSource, x: number, y: number, size: number, targetSize: number) {
  const canvas = document.createElement("canvas");
  canvas.width = targetSize;
  canvas.height = targetSize;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, x, y, size, size, 0, 0, targetSize, targetSize);
  return canvas;
}
