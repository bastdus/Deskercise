import type { DrawOp, Paint } from '@/core/share/layout';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

function paint(context: CanvasRenderingContext2D, fill: Paint, top: number, height: number): string | CanvasGradient {
  if (typeof fill === 'string') {
    return fill;
  }
  const gradient = context.createLinearGradient(0, top, 0, top + height);
  gradient.addColorStop(0, fill.from);
  gradient.addColorStop(1, fill.to);
  return gradient;
}

/** Fit a line: shrink the font down to `minSize`, then cut it with an ellipsis. */
function fitText(context: CanvasRenderingContext2D, op: Extract<DrawOp, { op: 'text' }>): void {
  let size = op.size;
  const font = () => `${op.weight} ${size}px ${FONT}`;
  context.font = font();
  while (size > op.minSize && context.measureText(op.text).width > op.maxWidth) {
    size -= 2;
    context.font = font();
  }
  let text = op.text;
  if (context.measureText(text).width > op.maxWidth) {
    const characters = [...text];
    while (characters.length > 1 && context.measureText(`${characters.join('')}…`).width > op.maxWidth) {
      characters.pop();
    }
    text = `${characters.join('').trimEnd()}…`;
  }
  context.fillStyle = op.color;
  context.textAlign = op.align;
  context.textBaseline = 'alphabetic';
  context.fillText(text, op.x, op.y);
}

function loadSvg(markup: string): Promise<HTMLImageElement> {
  // A blob URL keeps the canvas clean (exportable), unlike some data: URLs.
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The mascot image could not be drawn.'));
    };
    image.src = url;
  });
}

/** Draw the card's operations on a canvas of the card's size. */
export async function drawCard(
  canvas: HTMLCanvasElement,
  ops: readonly DrawOp[],
  width: number,
  height: number,
): Promise<void> {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D is not available.');
  }
  // Images first, so the drawing below runs without awaiting in between.
  const images = new Map<string, HTMLImageElement>();
  for (const op of ops) {
    if (op.op === 'svg' && !images.has(op.markup)) {
      images.set(op.markup, await loadSvg(op.markup).catch(() => new Image()));
    }
  }
  context.clearRect(0, 0, width, height);
  for (const op of ops) {
    switch (op.op) {
      case 'rect':
        context.fillStyle = paint(context, op.fill, op.y, op.h);
        context.beginPath();
        context.roundRect(op.x, op.y, op.w, op.h, op.radius);
        context.fill();
        break;
      case 'text':
        fitText(context, op);
        break;
      case 'ring': {
        context.lineWidth = op.width;
        context.lineCap = 'round';
        const radius = op.radius - op.width / 2;
        context.strokeStyle = op.track;
        context.beginPath();
        context.arc(op.cx, op.cy, radius, 0, Math.PI * 2);
        context.stroke();
        if (op.progress > 0) {
          context.strokeStyle = op.color;
          context.beginPath();
          context.arc(op.cx, op.cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * op.progress);
          context.stroke();
        }
        break;
      }
      case 'svg': {
        const image = images.get(op.markup);
        if (image?.complete && image.naturalWidth > 0) {
          context.drawImage(image, op.x, op.y, op.size, op.size);
        }
        break;
      }
      case 'dot':
        context.fillStyle = op.fill;
        context.beginPath();
        context.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
        context.fill();
        break;
    }
  }
}

/** The canvas as a PNG. Never stored: made again for each share. */
export function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be made.'))), 'image/png');
  });
}
