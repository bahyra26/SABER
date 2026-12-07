import { materialPhotoTypes, maxMaterialPhotoBytes } from "../materials";

function halfEvenOffset(gap: number) {
  const half = Math.floor(gap / 2);
  return half + ((gap % 2 && half % 2) ? 1 : 0);
}

function bilinearWeights(source: number, resized: number, crop: number, offset: number) {
  const scale = source / resized;
  const radius = Math.max(scale, 1);
  return Array.from({ length: crop }, (_, index) => {
    const center = (index + offset + 0.5) * scale;
    const start = Math.max(0, Math.floor(center - radius + 0.5));
    const end = Math.min(source, Math.floor(center + radius + 0.5));
    const weights = Array.from({ length: end - start }, (_, tap) =>
      1 - Math.abs(start + tap + 0.5 - center) / radius
    );
    const sum = weights.reduce((total, weight) => total + weight, 0);
    // Pillow uses 22-bit fixed-point coefficients and rounds each RGB pass to uint8.
    return { start, weights: weights.map((weight) => Math.round(weight / sum * 2 ** 22)) };
  });
}

export function resizeRgbToNchw(
  rgba: Uint8ClampedArray, width: number, height: number, size: number,
) {
  const short = Math.min(width, height);
  const resizedWidth = Math.floor(width * size / short);
  const resizedHeight = Math.floor(height * size / short);
  const xWeights = bilinearWeights(width, resizedWidth, size, halfEvenOffset(resizedWidth - size));
  const yWeights = bilinearWeights(height, resizedHeight, size, halfEvenOffset(resizedHeight - size));
  const horizontal = new Uint8Array(height * size * 3);
  const plane = size * size;
  const tensor = new Float32Array(3 * plane);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < size; x++) {
      const { start, weights } = xWeights[x];
      for (let channel = 0; channel < 3; channel++) {
        let value = 2 ** 21;
        for (let tap = 0; tap < weights.length; tap++) {
          value += rgba[(y * width + start + tap) * 4 + channel] * weights[tap];
        }
        horizontal[(y * size + x) * 3 + channel] = Math.floor(value / 2 ** 22);
      }
    }
  }
  for (let y = 0; y < size; y++) {
    const { start, weights } = yWeights[y];
    for (let x = 0; x < size; x++) {
      for (let channel = 0; channel < 3; channel++) {
        let value = 2 ** 21;
        for (let tap = 0; tap < weights.length; tap++) {
          value += horizontal[((start + tap) * size + x) * 3 + channel] * weights[tap];
        }
        tensor[channel * plane + y * size + x] = Math.floor(value / 2 ** 22) / 255;
      }
    }
  }
  return tensor;
}

export async function preprocessMaterialImage(file: Blob, size: number) {
  if (!materialPhotoTypes.includes(file.type as typeof materialPhotoTypes[number]) ||
      file.size === 0 || file.size > maxMaterialPhotoBytes) {
    throw new Error("Choose a JPEG, PNG, or WebP image up to 5 MiB.");
  }
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = file.type === "image/jpeg" ? header[0] === 255 && header[1] === 216 && header[2] === 255 :
    file.type === "image/png" ? [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => header[index] === value) :
    String.fromCharCode(...header.slice(0, 4)) === "RIFF" && String.fromCharCode(...header.slice(8, 12)) === "WEBP";
  if (!matches) throw new Error("Image contents do not match the selected format.");
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new Error("This browser cannot decode images for classification.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "none" });
  } catch {
    throw new Error("Could not read this image. Choose a valid JPEG, PNG, or WebP.");
  }
  const canvas = document.createElement("canvas");
  try {
    const { width, height } = bitmap;
    if (width * height > 24_000_000 || width > 8192 || height > 8192) {
      throw new Error("Choose an image under 24 megapixels and 8,192 pixels per side.");
    }
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser cannot read RGB image pixels.");
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    for (let offset = 3; offset < data.length; offset += 4) {
      if (data[offset] !== 255) throw new Error("Choose an opaque image for this test.");
    }
    return resizeRgbToNchw(data, width, height, size);
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
