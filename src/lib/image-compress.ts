export type CompressionOptions = {
  maxSizeKB?: number; // size budget; default 100 KB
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

  const maxSizeKB = options.maxSizeKB ?? 100;
  const targetMaxBytes = maxSizeKB * 1024;
  const maxWidth = options.maxWidth ?? 1200;
  const maxHeight = options.maxHeight ?? 1200;
  const minQuality = options.minQuality ?? 0.72;
  const preferFormat = options.preferFormat ?? "image/webp";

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

  // Spend the whole size budget on quality: try the largest dimensions first and, for each, find the HIGHEST
  // quality that fits. Only shrink the picture when quality would otherwise fall below a clean level.
  const longest = Math.max(curWidth, curHeight);
  // Never go below 1000px on the long side: sharpness matters more than hitting the budget exactly.
  const sides = [longest, 1200, 1100, 1000]
    .filter((v, i, all) => v <= longest && all.indexOf(v) === i)
    .sort((x, y) => y - x);

  const draw = (side: number) => {
    const k = side / longest;
    canvas.width = Math.max(1, Math.round(curWidth * k));
    canvas.height = Math.max(1, Math.round(curHeight * k));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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
    for (const floor of [options.minQuality ?? 0.8, 0.72]) {
      for (const side of sides) {
        draw(side);
        bestBlob = await bestFit(floor);
        if (bestBlob) break;
      }
      if (bestBlob) break;
    }
  }

  // Over budget even so (very detailed photo): keep it sharp and let the file be a little larger.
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
