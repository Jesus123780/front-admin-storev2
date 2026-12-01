/**
 * Client-side image optimization with browser APIs only (no packages):
 * `createImageBitmap` (applies EXIF orientation) + `<canvas>` re-encoding.
 * Re-encoding drops every metadata block (EXIF/GPS), resizes to a maximum side,
 * converts to WebP (PNG fallback) and lowers the quality until it fits the budget.
 */

export interface OptimizeOptions {
  /** Longest side in px of the result (never upscales). */
  maxSide: number
  /** Target size; quality and then dimensions are reduced to meet it. */
  maxBytes: number
  /** Initial WebP quality (0-1). */
  quality?: number
  /** Lowest quality tried before shrinking dimensions. */
  minQuality?: number
}

export interface OptimizedImage {
  file: File
  width: number
  height: number
  originalBytes: number
}

/** Pixel area (from react-easy-crop `onCropComplete`). */
export interface CropArea { x: number, y: number, width: number, height: number }

export const PRODUCT_IMAGE_OPTIONS: OptimizeOptions = { maxSide: 1600, maxBytes: 900 * 1024 }
export const THUMB_IMAGE_OPTIONS: OptimizeOptions = { maxSide: 1024, maxBytes: 500 * 1024 }

/** Formats kept as-is (re-encoding a GIF would drop its animation). */
const PASSTHROUGH_TYPES = new Set(['image/gif'])

/** Fits `width × height` inside a `maxSide` box keeping the aspect ratio. */
export const fitWithin = (width: number, height: number, maxSide: number): { width: number, height: number } => {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

/**
 * Encodes with decreasing quality, then decreasing size, until the blob fits
 * `maxBytes`. `encode` is injected so the strategy is testable without canvas.
 */
export const encodeWithinBudget = async (
  encode: (scale: number, quality: number) => Promise<Blob | null>,
  { maxBytes, quality = 0.86, minQuality = 0.6 }: Pick<OptimizeOptions, 'maxBytes' | 'quality' | 'minQuality'>
): Promise<Blob | null> => {
  let best: Blob | null = null
  for (let scale = 1; scale >= 0.35; scale = Math.round((scale * 0.8) * 100) / 100) {
    for (let q = quality; q >= minQuality - 1e-9; q = Math.round((q - 0.08) * 100) / 100) {
      const blob = await encode(scale, q)
      if (!blob) {return best}
      if (!best || blob.size < best.size) {best = blob}
      if (blob.size <= maxBytes) {return blob}
    }
  }
  return best
}

const loadBitmap = async (file: Blob): Promise<ImageBitmap | HTMLImageElement> => {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // Fall back to <img> (older engines without options support).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

const sizeOf = (source: ImageBitmap | HTMLImageElement): { width: number, height: number } =>
  'naturalWidth' in source
    ? { width: source.naturalWidth, height: source.naturalHeight }
    : { width: source.width, height: source.height }

const canvasToBlob = async (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  await new Promise(resolve => { canvas.toBlob(resolve, type, quality) })

let webpSupport: boolean | null = null
const supportsWebp = async (): Promise<boolean> => {
  if (webpSupport !== null) {return webpSupport}
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const blob = await canvasToBlob(canvas, 'image/webp', 0.8)
  webpSupport = blob?.type === 'image/webp'
  return webpSupport
}

/** Draws `source` (optionally cropped/rotated) into a canvas of the given size. */
const draw = (
  source: CanvasImageSource,
  sourceRect: { x: number, y: number, width: number, height: number },
  width: number,
  height: number
): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {throw new Error('Tu navegador no permite procesar imágenes.')}
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, sourceRect.x, sourceRect.y, sourceRect.width, sourceRect.height, 0, 0, width, height)
  return canvas
}

/** Applies a rotation (degrees) around the center, returning a new canvas. */
const rotate = (source: ImageBitmap | HTMLImageElement, degrees: number): HTMLCanvasElement => {
  const { width, height } = sizeOf(source)
  const radians = (degrees * Math.PI) / 180
  const sin = Math.abs(Math.sin(radians))
  const cos = Math.abs(Math.cos(radians))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * cos + height * sin)
  canvas.height = Math.round(width * sin + height * cos)
  const context = canvas.getContext('2d')
  if (!context) {throw new Error('Tu navegador no permite procesar imágenes.')}
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate(radians)
  context.drawImage(source, -width / 2, -height / 2)
  return canvas
}

/**
 * Optimizes an image before uploading it: optional crop/rotation, resize,
 * WebP re-encode (no metadata) within a size budget. GIFs are kept untouched.
 */
export const optimizeImage = async (
  file: File,
  options: OptimizeOptions,
  crop?: { area: CropArea, rotation?: number }
): Promise<OptimizedImage> => {
  if (PASSTHROUGH_TYPES.has(file.type)) {
    return { file, width: 0, height: 0, originalBytes: file.size }
  }

  const bitmap = await loadBitmap(file)
  try {
    const rotation = crop?.rotation ?? 0
    const base: CanvasImageSource = rotation !== 0 ? rotate(bitmap, rotation) : bitmap
    const baseSize = base instanceof HTMLCanvasElement ? { width: base.width, height: base.height } : sizeOf(bitmap)
    const area = crop?.area ?? { x: 0, y: 0, width: baseSize.width, height: baseSize.height }
    const target = fitWithin(area.width, area.height, options.maxSide)
    const type = await supportsWebp() ? 'image/webp' : 'image/png'

    let last = target
    const blob = await encodeWithinBudget(async (scale, quality) => {
      last = { width: Math.max(1, Math.round(target.width * scale)), height: Math.max(1, Math.round(target.height * scale)) }
      return await canvasToBlob(draw(base, area, last.width, last.height), type, quality)
    }, options)

    if (!blob) {throw new Error('No se pudo optimizar la imagen.')}
    const extension = blob.type === 'image/webp' ? 'webp' : 'png'
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'imagen'}.${extension}`
    return { file: new File([blob], name, { type: blob.type }), width: last.width, height: last.height, originalBytes: file.size }
  } finally {
    if ('close' in bitmap) {bitmap.close()}
  }
}
