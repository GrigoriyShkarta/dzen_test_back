import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { IS_PUBLIC_KEY } from '../auth.constants';
import { AuthService } from '../auth.service';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = this.getRequest(context);
    const token = this.extractBearerToken(request?.headers?.authorization);

    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    request.user = await this.authService.verifyAccessToken(token);
    return true;
  }

  private getRequest(context: ExecutionContext): AuthenticatedRequest {
    if (
      typeof context.getType === 'function' &&
      context.getType<string>() === 'graphql'
    ) {
      const gqlContext = GqlExecutionContext.create(context).getContext<{
        req: AuthenticatedRequest;
      }>();
      return gqlContext.req;
    }

    return context.switchToHttp().getRequest<AuthenticatedRequest>();
  }

  private extractBearerToken(authorization?: string): string | null {
    if (!authorization) {
      return null;
    }
    const [scheme, token] = authorization.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      return null;
    }
    return token.trim() || null;
  }
}
