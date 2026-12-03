export type CompressionOptions = {
  maxSizeKB?: number; // size cap; default 20 KB
  minSizeKB?: number; // default 1 KB
  maxWidth?: number; // default 1200px
  maxHeight?: number; // default 1200px
  initialQuality?: number; // default 0.85
  minQuality?: number; // default 0.35
  preferFormat?: "image/webp" | "image/jpeg";
};

export type CompressionResult = {
  file: File;
  blob: Blob;
  originalSize: number;
  compressedSize: number;
  compressionPercentage: number;
  width: number;
  height: number;
  mimeType: string;
  previewUrl: string;
  formattedOriginalSize: string;
  formattedCompressedSize: string;
};

const SUPPORTED_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
];

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateImageFile(file: File): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: "No file selected." };
  }
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  const hasSupportedExt =
    name.endsWith(".jpg") ||
    name.endsWith(".jpeg") ||
    name.endsWith(".png") ||
    name.endsWith(".webp");

  if (!SUPPORTED_MIME_TYPES.includes(type) && !hasSupportedExt) {
    return {
      valid: false,
      error: "Unsupported image format. Please upload JPG, PNG or WebP.",
    };
  }

  // Reject files that are absurdly large (> 25MB)
  if (file.size > 25 * 1024 * 1024) {
    return {
      valid: false,
      error: "File is too large. Please select an image under 25 MB.",
    };
  }

  return { valid: true };
}

export async function compressImage(
  file: File,
  options: CompressionOptions = {},
): Promise<CompressionResult> {
  const validation = validateImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const maxSizeKB = options.maxSizeKB ?? 20;
  const targetMaxBytes = maxSizeKB * 1024;
  const maxWidth = options.maxWidth ?? 1200;
  const maxHeight = options.maxHeight ?? 1200;
  const minQuality = options.minQuality ?? 0.4;
  // Some phones (iPhone Safari) cannot write WebP and silently produce a huge PNG instead: use JPEG there.
  const wanted = options.preferFormat ?? "image/webp";
  const probe = document.createElement("canvas");
  probe.width = probe.height = 2;
  const preferFormat = probe.toDataURL(wanted).startsWith(`data:${wanted}`) ? wanted : "image/jpeg";

  // Load image
  const img = await loadImage(file);
  let curWidth = img.naturalWidth || img.width;
  let curHeight = img.naturalHeight || img.height;

  // Scale down dimensions to fit bounding box while strictly preserving aspect ratio
  if (curWidth > maxWidth || curHeight > maxHeight) {
    const ratio = Math.min(maxWidth / curWidth, maxHeight / curHeight);
    curWidth = Math.round(curWidth * ratio);
    curHeight = Math.round(curHeight * ratio);
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Unable to create canvas context for image processing.");
  }

  // Enable high-quality image smoothing
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Spend the whole size budget on quality. Prefer a larger picture, but never at a blotchy quality level.
  const longest = Math.max(curWidth, curHeight);
  const sides = [longest, 1200, 1100, 1000, 900, 800, 720, 640, 560, 480]
    .filter((v, i, all) => v <= longest && all.indexOf(v) === i)
    .sort((x, y) => y - x);

  const draw = (side: number) => {
    const k = side / longest;
    const w = Math.max(1, Math.round(curWidth * k));
    const h = Math.max(1, Math.round(curHeight * k));
    // Camera photos are huge: shrinking them in halves keeps weave and zari detail clean (no shimmer or blur).
    let source: CanvasImageSource = img;
    let sw = img.naturalWidth || img.width;
    let sh = img.naturalHeight || img.height;
    while (sw > w * 2 && sh > h * 2) {
      const half = document.createElement("canvas");
      half.width = Math.round(sw / 2);
      half.height = Math.round(sh / 2);
      const hc = half.getContext("2d")!;
      hc.imageSmoothingEnabled = true;
      hc.imageSmoothingQuality = "high";
      hc.drawImage(source, 0, 0, half.width, half.height);
      source = half;
      sw = half.width;
      sh = half.height;
    }
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    if (sw > w) sharpen(ctx, w, h, 0.18);
  };
  const bestFit = async (floor: number): Promise<Blob | null> => {
    let low = floor, high = 0.95, found: Blob | null = null;
    const first = await canvasToBlob(canvas, preferFormat, floor);
    if (!first || first.size > targetMaxBytes) return null;
    found = first;
    for (let i = 0; i < 6; i++) {
      const mid = (low + high) / 2;
      const blob = await canvasToBlob(canvas, preferFormat, mid);
      if (blob && blob.size <= targetMaxBytes) {
        found = blob;
        low = mid;
      } else {
        high = mid;
      }
    }
    return found;
  };

  let bestBlob: Blob | null = null;
  // A file that is already small enough and not oversized is kept exactly as it is: no quality is lost.
  const alreadyFine =
    file.size <= targetMaxBytes &&
    (file.type === "image/webp" || file.type === "image/jpeg") &&
    (img.naturalWidth || img.width) <= maxWidth &&
    (img.naturalHeight || img.height) <= maxHeight;
  if (alreadyFine) {
    draw(longest);
    bestBlob = file;
  } else {
    const passes: [number, number][] = [[0.72, 800], [0.62, 640], [0.52, 560], [minQuality, 0]];
    for (const [floor, smallest] of passes) {
      for (const side of sides.filter((v) => v >= Math.min(smallest, longest))) {
        draw(side);
        bestBlob = await bestFit(floor);
        if (bestBlob) break;
      }
      if (bestBlob) break;
    }
  }

  // Extremely detailed photo: smallest size so the cap still holds.
  if (!bestBlob) {
    draw(sides[sides.length - 1] || longest);
    bestBlob = (await canvasToBlob(canvas, preferFormat, minQuality)) || file;
  }

  const originalSize = file.size;
  const compressedSize = bestBlob.size;
  const diff = Math.max(0, originalSize - compressedSize);
  const compressionPercentage =
    originalSize > 0 ? Math.round((diff / originalSize) * 100) : 0;

  const ext = bestBlob.type === "image/webp" ? "webp" : bestBlob.type === "image/png" ? "png" : "jpg";
  const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || "image";
  const compressedFile = new File([bestBlob], `${baseName}.${ext}`, {
    type: bestBlob.type,
    lastModified: Date.now(),
  });

  const previewUrl = URL.createObjectURL(bestBlob);

  return {
    file: compressedFile,
    blob: bestBlob,
    originalSize,
    compressedSize,
    compressionPercentage,
    width: canvas.width,
    height: canvas.height,
    mimeType: bestBlob.type,
    previewUrl,
    formattedOriginalSize: formatFileSize(originalSize),
    formattedCompressedSize: formatFileSize(compressedSize),
  };
}

/** Gentle sharpening to restore the crispness lost when a large photo is made small. */
function sharpen(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const image = ctx.getImageData(0, 0, w, h);
  const out = image.data;
  const src = new Uint8ClampedArray(out);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const around = src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c];
        out[i + c] = src[i + c] * (1 + 4 * amount) - around * amount;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image file."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), format, quality);
  });
}
