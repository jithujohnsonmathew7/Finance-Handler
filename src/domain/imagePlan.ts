export const JPEG_QUALITY = 0.91;
export const MAX_EDGE = 2600;

export type ImageDecision =
  | { action: 'keep'; note: string }
  | { action: 'jpeg'; quality: number; width: number; height: number; note: string };

export function fittedSize(width: number, height: number, maxEdge = MAX_EDGE): { width: number; height: number } {
  const edge = Math.max(width, height);
  if (edge <= maxEdge || edge === 0) return { width, height };
  const scale = maxEdge / edge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function decideImageTreatment(input: {
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
}): ImageDecision {
  const fitted = fittedSize(input.width, input.height);
  const resized = fitted.width !== input.width || fitted.height !== input.height;
  const png = input.mimeType === 'image/png';
  const jpeg = input.mimeType === 'image/jpeg' || input.mimeType === 'image/jpg';
  if (png && !resized && input.byteSize <= 2_500_000) {
    return { action: 'keep', note: 'PNG stored unchanged so receipt text stays lossless.' };
  }
  if (jpeg && !resized && input.byteSize <= 1_500_000) {
    return { action: 'keep', note: 'JPEG stored unchanged because it is already a reasonable size.' };
  }
  return {
    action: 'jpeg',
    quality: JPEG_QUALITY,
    width: fitted.width,
    height: fitted.height,
    note: resized
      ? 'Resized to keep the long edge at 2600 pixels and saved as JPEG at quality 91. This is lossy compression; it is not lossless.'
      : 'Saved as JPEG at quality 91 to reduce size. This is lossy compression; it is not lossless. Small print should remain readable.',
  };
}
