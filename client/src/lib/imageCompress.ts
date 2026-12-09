/**
 * Compresses an uploaded image in the browser so it stays well within
 * Vercel serverless request limits and Firestore 1 MB document limits.
 */
export async function compressImageFile(
  file: File,
  options: { maxDim?: number; quality?: number } = {},
): Promise<File> {
  const maxDim = options.maxDim ?? 960;
  const quality = options.quality ?? 0.76;

  if (!file.type.startsWith('image/') || file.size <= 120 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const nextName = file.name.replace(/\.\w+$/, '.jpg');
          resolve(new File([blob], nextName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
