import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { CookieOptions } from 'express';
import { PrismaService } from '../database/prisma.service';
import { NodeEnvironment } from '../config/env.validation';
import {
  ACCESS_COOKIE_PATH,
  DEV_JWT_ACCESS_SECRET,
  DEV_JWT_REFRESH_SECRET,
  REFRESH_COOKIE_PATH,
} from './auth.constants';
import { AuthResponseDto, AuthUserDto } from './dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import {
  hashPassword,
  hashToken,
  parseDurationToMs,
  verifyPassword,
} from './password.util';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
  AuthTokensResult,
  RefreshTokenPayload,
} from './types/jwt-payload';

const DEFAULT_ACCESS_TTL_MS = 15 * 60 * 1000;
const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REVOKED_TOKEN_RETENTION_MS = 24 * 60 * 60 * 1000;
const JWT_ALGORITHM = 'HS256' as const;
// Valid scrypt format (16-byte salt hex : 64-byte derived key hex) used to equalize login timing when user does not exist
const DUMMY_PASSWORD_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlMs: number;
  private readonly refreshTtlSeconds: number;
  private readonly cookieSecure: boolean;
  private readonly cookieSameSite: 'lax' | 'strict' | 'none';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    const nodeEnv = this.configService.get<NodeEnvironment>('NODE_ENV');
    const configuredAccessSecret = this.configService
      .get<string>('JWT_ACCESS_SECRET')
      ?.trim();
    const configuredRefreshSecret = this.configService
      .get<string>('JWT_REFRESH_SECRET')
      ?.trim();

    if (
      nodeEnv === NodeEnvironment.Production &&
      (!configuredAccessSecret || !configuredRefreshSecret)
    ) {
      throw new Error(
        'Fatal: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be explicitly configured in production.',
      );
    }

    this.accessSecret = configuredAccessSecret || DEV_JWT_ACCESS_SECRET;
    this.refreshSecret = configuredRefreshSecret || DEV_JWT_REFRESH_SECRET;

    const accessExpiresRaw =
      this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    const refreshExpiresRaw =
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';

    const accessTtlMs = parseDurationToMs(
      accessExpiresRaw,
      DEFAULT_ACCESS_TTL_MS,
    );
    this.accessTtlSeconds = Math.max(1, Math.floor(accessTtlMs / 1000));
    this.refreshTtlMs = parseDurationToMs(
      refreshExpiresRaw,
      DEFAULT_REFRESH_TTL_MS,
    );
    this.refreshTtlSeconds = Math.max(1, Math.floor(this.refreshTtlMs / 1000));

    const cookieSameSiteRaw = this.configService
      .get<string>('COOKIE_SAME_SITE')
      ?.trim()
      .toLowerCase();
    this.cookieSameSite =
      cookieSameSiteRaw === 'none' ||
      cookieSameSiteRaw === 'strict' ||
      cookieSameSiteRaw === 'lax'
        ? cookieSameSiteRaw
        : 'lax';

    const cookieSecureRaw = this.configService.get<string>('COOKIE_SECURE');
    this.cookieSecure =
      this.cookieSameSite === 'none'
        ? true
        : cookieSecureRaw !== undefined
          ? cookieSecureRaw.toLowerCase() === 'true'
          : nodeEnv === NodeEnvironment.Production;
  }

  async register(dto: RegisterDto): Promise<AuthTokensResult> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    const passwordHash = await hashPassword(dto.password);

    const created = await this.prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    return this.issueTokensForUser(created);
  }

  async login(dto: LoginDto): Promise<AuthTokensResult> {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    if (!user) {
      await verifyPassword(dto.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValid = await verifyPassword(dto.password, user.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokensForUser({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokensResult> {
    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        rawRefreshToken,
        {
          secret: this.refreshSecret,
          algorithms: [JWT_ALGORITHM],
        },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || typeof payload.sub !== 'number') {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
          },
        },
      },
    });

    const now = new Date();
    if (!stored) {
      throw new UnauthorizedException('Refresh token is revoked or expired');
    }

    if (stored.revokedAt !== null) {
      // RFC 9700 refresh token reuse detection: revoke all active sessions for this user
      this.logger.warn(
        `Refresh token reuse detected for userId=${stored.userId}; revoking all active refresh tokens`,
      );
      await this.prisma.refreshToken.updateMany({
        where: {
          userId: stored.userId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    if (stored.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedException('Refresh token is revoked or expired');
    }

    const user: AuthenticatedUser = {
      id: stored.user.id,
      email: stored.user.email,
      name: stored.user.name,
      role: stored.user.role,
    };

    const { accessToken, refreshToken, refreshExpiresAt } =
      await this.signTokenPair(user);

    const nextHash = hashToken(refreshToken);
    const revokedCutoff = new Date(now.getTime() - REVOKED_TOKEN_RETENTION_MS);

    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: {
          id: stored.id,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      if (revoked.count === 0) {
        throw new UnauthorizedException('Refresh token was already used');
      }

      await tx.refreshToken.deleteMany({
        where: {
          userId: user.id,
          OR: [
            { expiresAt: { lt: now } },
            { revokedAt: { lt: revokedCutoff } },
          ],
        },
      });

      await tx.refreshToken.create({
        data: {
          tokenHash: nextHash,
          userId: user.id,
          expiresAt: refreshExpiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      user,
    };
  }

  async logout(rawRefreshToken?: string): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashToken(rawRefreshToken),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async getMe(userId: number): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    return user;
  }

  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ): Promise<AuthResponseDto> {
    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    const nextEmail =
      dto.email !== undefined ? dto.email.trim().toLowerCase() : undefined;

    if (nextName === undefined && nextEmail === undefined) {
      throw new BadRequestException(
        'At least one profile field must be provided',
      );
    }

    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    if (!currentUser) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (nextEmail !== undefined && nextEmail !== currentUser.email) {
      const existingByEmail = await this.prisma.user.findUnique({
        where: { email: nextEmail },
        select: { id: true },
      });
      if (existingByEmail && existingByEmail.id !== userId) {
        throw new ConflictException('A user with this email already exists');
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(nextEmail !== undefined ? { email: nextEmail } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    const safeUser: AuthenticatedUser = {
      id: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
    };

    const accessPayload: AccessTokenPayload = {
      sub: safeUser.id,
      email: safeUser.email,
      name: safeUser.name,
      role: safeUser.role,
      type: 'access',
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.accessSecret,
      expiresIn: this.accessTtlSeconds,
      algorithm: JWT_ALGORITHM,
    });

    return {
      accessToken,
      user: safeUser,
    };
  }

  async changePassword(
    userId: number,
    dto: ChangePasswordDto,
  ): Promise<AuthTokensResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    const isCurrentValid = await verifyPassword(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!isCurrentValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const nextPasswordHash = await hashPassword(dto.newPassword);
    const safeUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const { accessToken, refreshToken, refreshExpiresAt } =
      await this.signTokenPair(safeUser);
    const now = new Date();
    const nextRefreshHash = hashToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: safeUser.id },
        data: { passwordHash: nextPasswordHash },
      });

      await tx.refreshToken.updateMany({
        where: {
          userId: safeUser.id,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await tx.refreshToken.create({
        data: {
          tokenHash: nextRefreshHash,
          userId: safeUser.id,
          expiresAt: refreshExpiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      user: safeUser,
    };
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

  getAccessCookieOptions(includeMaxAge = true): CookieOptions {
    const base: CookieOptions = {
      httpOnly: true,
      sameSite: this.cookieSameSite,
      secure: this.cookieSecure,
      path: ACCESS_COOKIE_PATH,
    };

    if (includeMaxAge) {
      return {
        ...base,
        maxAge: this.accessTtlSeconds * 1000,
      };
    }

    return base;
  }

  getRefreshCookieOptions(expiresAt?: Date): CookieOptions {
    const base: CookieOptions = {
      httpOnly: true,
      sameSite: this.cookieSameSite,
      secure: this.cookieSecure,
      path: REFRESH_COOKIE_PATH,
    };

    if (expiresAt) {
      return {
        ...base,
        maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
      };
    }

    return base;
  }

  private async issueTokensForUser(
    user: AuthenticatedUser,
  ): Promise<AuthTokensResult> {
    const safeUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const { accessToken, refreshToken, refreshExpiresAt } =
      await this.signTokenPair(safeUser);
    const now = new Date();
    const revokedCutoff = new Date(now.getTime() - REVOKED_TOKEN_RETENTION_MS);

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.deleteMany({
        where: {
          userId: safeUser.id,
          OR: [
            { expiresAt: { lt: now } },
            { revokedAt: { lt: revokedCutoff } },
          ],
        },
      });

      await tx.refreshToken.create({
        data: {
          tokenHash: hashToken(refreshToken),
          userId: safeUser.id,
          expiresAt: refreshExpiresAt,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt,
      user: safeUser,
    };
  }

  private async signTokenPair(user: AuthenticatedUser): Promise<{
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
  }> {
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      type: 'access',
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      jti: randomUUID(),
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.accessSecret,
        expiresIn: this.accessTtlSeconds,
        algorithm: JWT_ALGORITHM,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtlSeconds,
        algorithm: JWT_ALGORITHM,
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: new Date(Date.now() + this.refreshTtlMs),
    };
  }
}
