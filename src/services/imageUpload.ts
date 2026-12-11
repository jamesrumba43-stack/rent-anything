import { getAuthHeaders } from './apiClient';

/**
 * Compresses image files selected from phone gallery or camera using an HTML5 Canvas
 * and uploads them to the RentAnything server (/api/uploads) so they persist cleanly
 * and match their exact listing.
 */

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function compressImageDataUrl(dataUrl: string, maxDim = 1280, quality = 0.84): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * ratio));
      const height = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function uploadRealProductImages(fileList: FileList | File[]): Promise<string[]> {
  const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
  if (files.length === 0) return [];

  const compressedPayload: Array<{ dataUrl: string; mimeType: string }> = [];
  for (const file of files) {
    const rawDataUrl = await readFileAsDataUrl(file);
    const compressed = await compressImageDataUrl(rawDataUrl);
    compressedPayload.push({ dataUrl: compressed, mimeType: 'image/jpeg' });
  }

  try {
    const res = await fetch('/api/uploads', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ files: compressedPayload }),
    });
    if (res.ok) {
      const json = (await res.json()) as { urls?: string[] };
      if (Array.isArray(json.urls) && json.urls.length > 0) {
        return json.urls;
      }
    }
  } catch {
    // Fallback to compressed DataURLs if backend upload is temporarily unreachable
  }

  return compressedPayload.map((p) => p.dataUrl);
}
