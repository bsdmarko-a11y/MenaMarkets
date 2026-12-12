// core/errors.ts — OWNER: Lead.
/** Throw this anywhere; the HTTP layer turns it into { error: { code, message } } with the given status. */
export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status; this.code = code; this.details = details;
  }
}
export const badRequest = (code: string, message: string, details?: unknown) => new AppError(400, code, message, details);
export const forbidden = (code: string, message: string) => new AppError(403, code, message);
export const notFound = (what = 'Not found') => new AppError(404, 'not_found', what);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
