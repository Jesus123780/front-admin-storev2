import { type CatalogImage, type CatalogImagesResponse } from './queries'

/** Files per `addCatalogImages` request (the server rejects larger requests). */
export const MAX_FILES_PER_REQUEST = 5

export interface BatchUploadResult {
  /** Every file of every batch was saved. */
  success: boolean
  message: string
  /** Gallery returned by the last answered batch (null if none answered). */
  data: CatalogImage[] | null
  errors: string[]
  /** Aligned with `files`: created imageId, or null when that file was not saved. */
  createdImageIds: Array<string | null>
}

/**
 * Uploads the files in sequential batches of `size` and merges the answers.
 * A failed batch is reported (its files get null ids) without dropping the others.
 */
export const uploadInBatches = async (
  files: File[],
  upload: (batch: File[]) => Promise<CatalogImagesResponse | null | undefined>,
  fallback: string,
  size = MAX_FILES_PER_REQUEST
): Promise<BatchUploadResult> => {
  const result: BatchUploadResult = { success: true, message: '', data: null, errors: [], createdImageIds: [] }
  const failures: string[] = []
  for (let start = 0; start < files.length; start += size) {
    const batch = files.slice(start, start + size)
    let response: CatalogImagesResponse | null | undefined = null
    try {
      response = await upload(batch)
      if (!response?.success) {failures.push(response?.message || fallback)}
    } catch (cause) {
      failures.push(cause instanceof Error ? cause.message : fallback)
    }
    if (response && Array.isArray(response.data)) {result.data = response.data}
    if (response?.errors?.length) {result.errors.push(...response.errors)}
    const ids = response?.success ? response.createdImageIds ?? [] : []
    batch.forEach((_file, index) => { result.createdImageIds.push(ids[index] ?? null) })
  }
  result.success = failures.length === 0 && result.createdImageIds.every(Boolean)
  result.message = failures.join(' ')
  return result
}
