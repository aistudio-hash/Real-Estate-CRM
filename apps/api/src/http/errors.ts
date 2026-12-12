export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500;

/** An error the caller is meant to see: its code, message and field reach the response as they are. */
export class ApiError extends Error {
  constructor(readonly status: ErrorStatus, readonly code: string, message: string, readonly field?: string) {
    super(message);
    this.name = 'ApiError';
  }
}
