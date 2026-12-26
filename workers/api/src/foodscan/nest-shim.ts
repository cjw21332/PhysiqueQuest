// Stands in for '@nestjs/common' and '@nestjs/config' when the backend's scanner files are bundled here (wrangler.toml [alias]).
// Only what those files use: decorators do nothing, exceptions keep Nest's status and body.
const decorator = () => () => undefined;
export const Injectable = decorator, Inject = decorator, Optional = decorator;

/** Named only as a constructor type; the edge entry passes its own reader. */
export class ConfigService {}

const line = (level: 'info' | 'warn' | 'error', context: string, message: unknown) =>
  console[level](JSON.stringify({ level, context, ...(message && typeof message === 'object' ? message : { msg: String(message) }) }));
export class Logger {
  constructor(private readonly context = '') {}
  log(message: unknown) { line('info', this.context, message); }
  warn(message: unknown) { line('warn', this.context, message); }
  error(message: unknown) { line('error', this.context, message); }
}

export class HttpException extends Error {
  constructor(private readonly response: string | object, private readonly status: number) {
    super(typeof response === 'string' ? response : String((response as { message?: unknown }).message));
  }
  getStatus() { return this.status; }
  getResponse() { return this.response; }
}
const named = (status: number, error: string) => class extends HttpException {
  constructor(message: string) { super({ message, error, statusCode: status }, status); }
};
export const BadRequestException = named(400, 'Bad Request');
export const ServiceUnavailableException = named(503, 'Service Unavailable');
