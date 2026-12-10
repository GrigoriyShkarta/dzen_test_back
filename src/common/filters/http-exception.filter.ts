import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

interface ErrorResponseBody {
  statusCode: number;
  message: string | string[];
  error: string;
  timestamp: string;
  path: string;
}

function sanitizeLogValue(raw: string): string {
  const capped = raw.slice(0, 300);
  let out = '';
  for (let i = 0; i < capped.length; i++) {
    const code = capped.charCodeAt(i);
    out += code < 32 || code === 127 ? ' ' : capped[i];
  }
  return out;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      throw exception;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else if (
        typeof exceptionResponse === 'object' &&
        exceptionResponse !== null
      ) {
        const body = exceptionResponse as Record<string, unknown>;
        if (typeof body.message === 'string' || Array.isArray(body.message)) {
          message = body.message as string | string[];
        } else {
          message = exception.message;
        }
        error = typeof body.error === 'string' ? body.error : exception.name;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        message = 'Requested resource was not found';
        error = 'Not Found';
      } else if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        message = 'Resource conflict: duplicate unique value';
        error = 'Conflict';
      } else if (exception.code === 'P2003') {
        statusCode = HttpStatus.BAD_REQUEST;
        message = 'Invalid reference to a related resource';
        error = 'Bad Request';
      } else {
        this.logger.error(
          `Unhandled Prisma error ${sanitizeLogValue(exception.code)} on ${sanitizeLogValue(request.method)} ${sanitizeLogValue(request.url)}`,
        );
      }
    } else {
      const logMessage =
        exception instanceof Error ? exception.message : 'Unknown error';
      this.logger.error(
        `Unhandled exception on ${sanitizeLogValue(request.method)} ${sanitizeLogValue(request.url)}: ${sanitizeLogValue(logMessage)}`,
      );
    }

    const body: ErrorResponseBody = {
      statusCode,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(statusCode).json(body);
  }
}
