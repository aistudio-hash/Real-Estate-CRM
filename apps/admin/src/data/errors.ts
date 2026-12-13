/** Errors the repositories throw. Their own module, so the API adapters can extend them without an import cycle. */
export class RepositoryError extends Error {
  /** `code` is the server's error code in real-data mode (e.g. MFA_REQUIRED), for screens that act on it. */
  constructor(message: string, readonly field?: string, readonly code?: string) { super(message); this.name = 'RepositoryError'; }
}

/** Real-data mode: this area has no real backend yet, so it shows nothing rather than demo records. */
export class NotConnectedError extends RepositoryError {
  constructor(readonly area: string, readonly arrives: string) { super(`${area} is not connected yet. It arrives in ${arrives}.`, undefined, 'NOT_CONNECTED'); this.name = 'NotConnectedError'; }
}
