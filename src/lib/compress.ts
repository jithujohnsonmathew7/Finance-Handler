import { decideImageTreatment } from '../domain/imagePlan';
import { validateAttachment } from '../domain/workflow';

export type PreparedFile = {
  blob: Blob;
  fileName: string;
  mimeType: string;
  compressed: boolean;
  note: string;
  previewUrl: string;
  originalBytes: number;
  storedBytes: number;
};

function baseName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const withoutExt = cleaned.replace(/\.[^.]+$/, '');
  return (withoutExt || 'receipt').slice(0, 70);
}

export async function prepareAttachment(file: File): Promise<PreparedFile> {
  const invalid = validateAttachment(file);
  if (invalid) throw new Error(invalid);
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const pdf = file.type === 'application/pdf' || extension === 'pdf';
  if (pdf) {
    return {
      blob: file,
      fileName: `${baseName(file.name)}.pdf`,
      mimeType: 'application/pdf',
      compressed: false,
      note: 'PDF stored unchanged. PDFs are not compressed, so the original pages stay intact.',
      previewUrl: URL.createObjectURL(file),
      originalBytes: file.size,
      storedBytes: file.size,
    };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This image could not be read. Export it as a JPG or PNG and try again.');
  }
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const decision = decideImageTreatment({
    mimeType: file.type || (extension === 'png' ? 'image/png' : 'image/jpeg'),
    byteSize: file.size,
    width: sourceWidth,
    height: sourceHeight,
  });
  if (decision.action === 'keep') {
    bitmap.close();
    const type = file.type || (extension === 'png' ? 'image/png' : 'image/jpeg');
    const ext = type === 'image/png' ? 'png' : 'jpg';
    return {
      blob: file,
      fileName: `${baseName(file.name)}.${ext}`,
      mimeType: type,
      compressed: false,
      note: decision.note,
      previewUrl: URL.createObjectURL(file),
      originalBytes: file.size,
      storedBytes: file.size,
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = decision.width;
  canvas.height = decision.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare the image.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, decision.width, decision.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, decision.width, decision.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', decision.quality));
  if (!blob) throw new Error('This browser could not compress the image. Try a different photo.');
  const resized = decision.width !== sourceWidth || decision.height !== sourceHeight;
  if (!resized && blob.size >= file.size && (file.type === 'image/jpeg' || file.type === 'image/jpg')) {
    return {
      blob: file,
      fileName: `${baseName(file.name)}.jpg`,
      mimeType: 'image/jpeg',
      compressed: false,
      note: 'JPEG stored unchanged because recompressing it would not make it smaller.',
      previewUrl: URL.createObjectURL(file),
      originalBytes: file.size,
      storedBytes: file.size,
    };
  }
  return {
    blob,
    fileName: `${baseName(file.name)}.jpg`,
    mimeType: 'image/jpeg',
    compressed: true,
    note: decision.note,
    previewUrl: URL.createObjectURL(blob),
    originalBytes: file.size,
    storedBytes: blob.size,
  };
}
