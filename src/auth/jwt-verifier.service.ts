import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DEV_JWT_ACCESS_SECRET } from './auth.constants';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
} from './types/jwt-payload';

const JWT_ALGORITHM = 'HS256' as const;

/**
 * Stateless JWT access-token verifier with zero database/Prisma dependency.
 * Used by both SessionsGateway (monolith) and the standalone RealtimeGatewayModule.
 */
@Injectable()
export class JwtVerifierService {
  private readonly accessSecret: string;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.accessSecret =
      this.configService.get<string>('JWT_ACCESS_SECRET')?.trim() ||
      DEV_JWT_ACCESS_SECRET;
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.accessSecret,
        algorithms: [JWT_ALGORITHM],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    if (
      payload.type !== 'access' ||
      typeof payload.sub !== 'number' ||
      typeof payload.email !== 'string'
    ) {
      throw new UnauthorizedException('Invalid access token payload');
    }

    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  }
}
