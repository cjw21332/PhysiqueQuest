import { HttpException } from '@nestjs/common';
import { ZodError } from 'zod';
import { AppError, ErrorCode, statusForCode } from './errors.js';

export interface BodyParserError extends Error {
  type?: string;
  status?: number;
  statusCode?: number;
  expose?: boolean;
}

const ERROR_CODES = Object.keys(ErrorCode) as Array<keyof typeof ErrorCode>;

/** Nest exceptions carry their own status; wrap rather than discard. */
function fromHttpException(err: HttpException): AppError {
  const status = err.getStatus();
  // 504 is claimed by both TIMEOUT and UPSTREAM_TIMEOUT; prefer the specific one.
  const code =
    ERROR_CODES.find((key) => key !== 'UPSTREAM_TIMEOUT' && statusForCode(key) === status) ??
    ERROR_CODES.find((key) => statusForCode(key) === status);

  const response = err.getResponse();
  let message = status >= 500 ? 'Service temporarily unavailable' : err.message;
  let details: unknown;

  if (status < 500 && typeof response === 'object' && response !== null) {
    const raw = (response as { message?: unknown }).message;
    if (typeof raw === 'string') {
      message = raw;
    } else if (Array.isArray(raw)) {
      // class-validator reports a string array; the client joins these.
      message = raw.join(', ');
      details = { issues: raw };
    }
  }

  return new AppError(code ?? ErrorCode.INTERNAL, message, {
    details,
    logMessage: status >= 500 ? err.stack ?? err.message : undefined,
    cause: err,
  });
}

/**
 * Normalises anything thrown on the way into a scan handler into a client-safe
 * AppError.
 *
 * Validation failures are folded into INVALID_REQUEST so the caller sees one
 * error shape regardless of whether Zod, class-validator or the body parser
 * produced it.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new AppError(ErrorCode.INVALID_REQUEST, 'Request failed validation', {
      details: {
        issues: err.issues.map((i) => ({
          path: i.path.join('.') || '(root)',
          code: i.code,
          message: i.message,
        })),
      },
    });
  }

  if (err instanceof HttpException) return fromHttpException(err);

  // Errors raised by the JSON body parser before any route handler runs.
  const bp = err as BodyParserError | undefined;
  if (bp?.type === 'entity.too.large') {
    return new AppError(ErrorCode.PAYLOAD_TOO_LARGE, 'Request body is too large');
  }
  if (bp?.type === 'entity.parse.failed' || (bp instanceof SyntaxError && 'body' in bp)) {
    return new AppError(ErrorCode.INVALID_REQUEST, 'Request body is not valid JSON');
  }
  if (bp?.type === 'encoding.unsupported' || bp?.type === 'charset.unsupported') {
    return new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, 'Unsupported content encoding or charset');
  }

  return new AppError(ErrorCode.INTERNAL, 'Internal server error', {
    logMessage: `unhandled error: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    cause: err,
  });
}
