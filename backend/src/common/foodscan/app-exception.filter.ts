import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { toAppError, type BodyParserError } from './to-app-error.js';
import { PinoLogger } from './pino-logger.js';
import { captureUnexpectedError } from '../sentry.js';
import type { ScanRequest } from './scan-request.js';

/**
 * Logs the failure and writes the scanner error envelope.
 *
 * Shared by {@link AppExceptionFilter} and {@link scannerBodyErrorHandler} so a
 * malformed request body is reported identically no matter which layer noticed
 * it.
 */
export function writeAppError(
  logger: PinoLogger,
  req: ScanRequest,
  res: Response,
  exception: unknown
): void {
  const appErr = toAppError(exception);
  const requestId = req.requestId ?? 'unknown';

  const logPayload = {
    event: 'request_failed',
    request_id: requestId,
    code: appErr.code,
    status: appErr.status,
    method: req.method,
    // req.path only: the query string can carry search terms.
    path: req.path,
    ...(req.durationMs === undefined ? {} : { duration_ms: req.durationMs }),
  };

  if (appErr.status >= 500) {
    captureUnexpectedError(appErr.cause ?? appErr, requestId);
    logger.event(
      'error',
      {
        ...logPayload,
        errorType: exception instanceof Error ? exception.name : 'Unknown',
      },
      'request failed'
    );
  } else {
    logger.event('warn', logPayload, 'request rejected');
  }

  if (res.headersSent) {
    // Too late to change the status line; hand off so the socket is closed.
    res.end();
    return;
  }

  if (typeof appErr.retryAfter === 'number') {
    res.setHeader('Retry-After', String(appErr.retryAfter));
  }

  res.status(appErr.status).json(appErr.toBody(requestId));
}

/**
 * Error `type` tags set by body-parser. Only these are claimed by
 * {@link scannerBodyErrorHandler}; anything else is forwarded untouched so Nest's
 * own filter stack still handles errors raised inside a route handler.
 */
const BODY_PARSER_ERROR_TYPES = new Set([
  'entity.parse.failed',
  'entity.too.large',
  'entity.verify.failed',
  'encoding.unsupported',
  'charset.unsupported',
  'request.aborted',
  'request.size.invalid',
  'parameters.too.many',
]);

/**
 * Express error middleware for the scanner routes.
 *
 * The JSON body parser rejects unparseable, oversized and mis-encoded bodies
 * before Nest has matched a route, so a controller-scoped filter never sees
 * them and the caller would otherwise receive Express's bare error. Register it
 * after `useBodyParser`, so it is downstream of the parser that raises these.
 *
 * Errors that did not come from the parser are passed straight on, keeping the
 * controller's own filter responsible for everything raised inside a handler.
 * Requests outside `scannerPaths` are likewise untouched: rewriting every
 * route's error body would strip the top-level `message` the web client reads.
 */
export function scannerBodyErrorHandler(
  logger: PinoLogger,
  scannerPaths: readonly string[]
): (err: unknown, req: Request, res: Response, next: NextFunction) => void {
  return (err, req, res, next) => {
    const type = (err as BodyParserError | undefined)?.type;
    const isScannerRoute = scannerPaths.some((p) => req.path === p || req.path.startsWith(`${p}/`));
    if (!isScannerRoute || !type || !BODY_PARSER_ERROR_TYPES.has(type)) {
      next(err);
      return;
    }
    writeAppError(logger, req as ScanRequest, res, err);
  };
}

/**
 * Terminal error handler for the food scan endpoints.
 *
 * Bound per-controller rather than registered globally: the web client reads
 * `message` and `error` off Nest's default exception body, so applying this
 * envelope everywhere would blank out the message on every existing route.
 */
@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    writeAppError(this.logger, http.getRequest<ScanRequest>(), http.getResponse<Response>(), exception);
  }
}
