import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  getRequestResponse(context: ExecutionContext): {
    req: Record<string, unknown>;
    res: Record<string, unknown>;
  } {
    if (context.getType<string>() === 'graphql') {
      const gqlCtx = GqlExecutionContext.create(context).getContext<{
        req: Request;
        res: Response;
      }>();
      return {
        req: gqlCtx.req as unknown as Record<string, unknown>,
        res: gqlCtx.res as unknown as Record<string, unknown>,
      };
    }

    return super.getRequestResponse(context);
  }
}
