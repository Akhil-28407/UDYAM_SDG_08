import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { isDuplicateKey } from '../database/db.service';

/** Safe, consistent error envelope: { statusCode, error, message, fields?, requestId }. Internals are logged, never returned. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = { message: 'Something went wrong on our side. Please try again.' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();
      body = typeof response === 'string' ? { message: response } : { ...(response as object) };
      if (Array.isArray(body.message)) body.message = (body.message as string[])[0];
    } else if (isDuplicateKey(exception)) {
      // Unique index violation (e.g. a double submit): explain the conflict instead of failing silently (T05).
      status = HttpStatus.CONFLICT;
      body = { message: 'This record already exists.' };
    } else if ((exception as { code?: number })?.code === 121) {
      // MongoDB schema validator rejected the write: never store an invalid record.
      status = HttpStatus.BAD_REQUEST;
      body = { message: 'The record failed validation and was not saved.' };
      this.logger.warn(`[${requestId}] document validation failed on ${req.method} ${req.url}`);
    } else {
      this.logger.error(`[${requestId}] ${req.method} ${req.url}`, exception instanceof Error ? exception.stack : String(exception));
    }

    res.status(status).json({
      statusCode: status,
      error: HttpStatus[status] ?? 'ERROR',
      ...body,
      requestId,
    });
  }
}
