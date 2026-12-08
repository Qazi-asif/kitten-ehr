// Phone photos are often over the 5MB upload limit, and HEIC does not display in
// most browsers. Re-encode both as a JPG before upload. If this browser cannot
// decode the file, the original is returned and the normal checks apply.
const MAX_EDGE = 2400;
const RESIZE_OVER_BYTES = 2 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function isHeic(file) {
  return /hei[cf]/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
}

function isConvertibleImage(file) {
  if (/gif/i.test(file.type || '')) return false;
  return /^image\//i.test(file.type || '') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, release: () => URL.revokeObjectURL(url) });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image could not be read'));
    };
    image.src = url;
  });
}

export async function prepareImageForUpload(file) {
  if (!file || !isConvertibleImage(file)) return file;
  if (!isHeic(file) && file.size <= RESIZE_OVER_BYTES) return file;

  try {
    const { image, release } = await loadImage(file);
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      if (!blob || (!isHeic(file) && blob.size >= file.size)) return file;
      const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } finally {
      release();
    }
  } catch {
    return file;
  }
}
