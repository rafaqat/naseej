import createClient from 'openapi-fetch'
import type { paths } from './schema'

export const API_BASE = '/api/v1'

export const api = createClient<paths>({
  // Absolute, because the Request constructor outside a browser (Vitest) rejects relative URLs.
  baseUrl: new URL(API_BASE, window.location.origin).href,
  credentials: 'include',
  // Resolve fetch per call so tests can stub globalThis.fetch after import.
  fetch: (request) => globalThis.fetch(request),
})

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: string[]

  constructor(status: number, code: string, message: string, details: string[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

type ApiResult<T> = { data?: T; error?: unknown; response: Response }

function errorBody(error: unknown): { code: string; message: string; details: string[] } | null {
  if (typeof error !== 'object' || error === null || !('error' in error)) return null
  const inner = (error as { error: unknown }).error
  if (typeof inner !== 'object' || inner === null) return null
  const { code, message, details } = inner as {
    code?: unknown
    message?: unknown
    details?: unknown
  }
  return {
    code: String(code ?? 'unknown'),
    message: String(message ?? ''),
    details: Array.isArray(details) ? details.map(String) : [],
  }
}

export async function unwrap<T>(call: Promise<ApiResult<T>>): Promise<T> {
  const { data, error, response } = await call
  if (response.ok) return data as T
  const body = errorBody(error)
  throw new ApiError(
    response.status,
    body?.code ?? 'http_error',
    body?.message ?? response.statusText,
    body?.details,
  )
}

export function checkResultBcfUrl(checkResultId: string): string {
  return `${API_BASE}/check_results/${encodeURIComponent(checkResultId)}/bcf`
}

export function toFormData(fields: Record<string, Blob | string | undefined>): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(key, value)
  }
  return form
}

export async function fetchUploadFile(
  uploadId: string,
  variant: 'original' | 'repaired',
): Promise<ArrayBuffer> {
  const response = await globalThis.fetch(
    `${API_BASE}/uploads/${encodeURIComponent(uploadId)}/file?variant=${variant}`,
    { credentials: 'include' },
  )
  if (!response.ok) throw new ApiError(response.status, 'http_error', response.statusText)
  return response.arrayBuffer()
}
