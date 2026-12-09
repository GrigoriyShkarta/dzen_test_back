import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthService } from '../auth.service';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

function createHttpContext(headers: Record<string, string> = {}): {
  context: ExecutionContext;
  request: AuthenticatedRequest;
} {
  const request = { headers } as unknown as AuthenticatedRequest;
  const context = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, request };
}

describe('JwtAuthGuard', () => {
  let reflector: Reflector;
  let authService: jest.Mocked<Pick<AuthService, 'verifyAccessToken'>>;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    reflector = new Reflector();
    authService = {
      verifyAccessToken: jest.fn(),
    };
    guard = new JwtAuthGuard(reflector, authService as unknown as AuthService);
  });

  it('allows public routes without Authorization header', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    const { context } = createHttpContext();

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects protected routes when Authorization header is missing or malformed', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

    const missing = createHttpContext({});
    await expect(guard.canActivate(missing.context)).rejects.toThrow(
      UnauthorizedException,
    );

    const malformed = createHttpContext({ authorization: 'Basic abc123' });
    await expect(guard.canActivate(malformed.context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('attaches authenticated user to request when Bearer token is valid', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const user = {
      id: 7,
      email: 'user@example.com',
      name: 'User',
      role: 'USER',
    };
    authService.verifyAccessToken.mockResolvedValue(user);

    const { context, request } = createHttpContext({
      authorization: 'Bearer valid-jwt-token',
    });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(authService.verifyAccessToken).toHaveBeenCalledWith(
      'valid-jwt-token',
    );
    expect(request.user).toEqual(user);
  });
});
