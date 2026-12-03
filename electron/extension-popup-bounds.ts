type Bounds = { x: number; y: number; width: number; height: number };
type Area = { x: number; y: number; width: number; height: number };

type ExtensionPopupBoundsInput = {
  content: { width: number; height: number };
  windowOrigin: { x: number; y: number };
  anchor: { right: number; bottom: number };
  workArea: Area;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function validDimension(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : fallback;
}

export function calculateExtensionPopupBounds({
  content,
  windowOrigin,
  anchor,
  workArea
}: ExtensionPopupBoundsInput): Bounds {
  const maxWidth = Math.max(1, Math.min(900, Math.floor(workArea.width - 24)));
  const maxHeight = Math.max(1, Math.min(900, Math.floor(workArea.height - 24)));
  const width = clamp(validDimension(content.width, 360), Math.min(220, maxWidth), maxWidth);
  const height = clamp(validDimension(content.height, 480), Math.min(140, maxHeight), maxHeight);
  const maxX = workArea.x + workArea.width - width;
  const maxY = workArea.y + workArea.height - height;

  return {
    x: clamp(windowOrigin.x + anchor.right - width, workArea.x, maxX),
    y: clamp(windowOrigin.y + anchor.bottom, workArea.y, maxY),
    width,
    height
  };
}
