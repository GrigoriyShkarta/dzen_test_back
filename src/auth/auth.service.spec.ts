import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { hashPassword, hashToken, verifyPassword } from './password.util';
import type { PrismaService } from '../database/prisma.service';

interface MockUserRecord {
  id: number;
  email: string;
  name: string;
  role: string;
  passwordHash: string;
}

interface MockRefreshRecord {
  id: number;
  tokenHash: string;
  userId: number;
  expiresAt: Date;
  revokedAt: Date | null;
}

describe('AuthService', () => {
  let users: MockUserRecord[];
  let refreshTokens: MockRefreshRecord[];
  let nextUserId: number;
  let nextTokenId: number;
  let prismaMock: Partial<PrismaService>;
  let authService: AuthService;

  beforeEach(() => {
    users = [];
    refreshTokens = [];
    nextUserId = 1;
    nextTokenId = 1;

    const txClient = {
      user: {
        findUnique: jest.fn(
          ({ where }: { where: { id?: number; email?: string } }) => {
            const found = users.find(
              (u) =>
                (where.id !== undefined && u.id === where.id) ||
                (where.email !== undefined && u.email === where.email),
            );
            return Promise.resolve(found ?? null);
          },
        ),
        create: jest.fn(
          ({
            data,
          }: {
            data: { email: string; name: string; passwordHash: string };
          }) => {
            const created: MockUserRecord = {
              id: nextUserId++,
              email: data.email,
              name: data.name,
              role: 'USER',
              passwordHash: data.passwordHash,
            };
            users.push(created);
            return Promise.resolve(created);
          },
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: number };
            data: { name?: string; email?: string; passwordHash?: string };
          }) => {
            const existing = users.find((u) => u.id === where.id);
            if (!existing) {
              return Promise.reject(new Error('User not found'));
            }
            if (data.name !== undefined) existing.name = data.name;
            if (data.email !== undefined) existing.email = data.email;
            if (data.passwordHash !== undefined) {
              existing.passwordHash = data.passwordHash;
            }
            return Promise.resolve({
              id: existing.id,
              email: existing.email,
              name: existing.name,
              role: existing.role,
              passwordHash: existing.passwordHash,
            });
          },
        ),
      },
      refreshToken: {
        create: jest.fn(
          ({
            data,
          }: {
            data: { tokenHash: string; userId: number; expiresAt: Date };
          }) => {
            const record: MockRefreshRecord = {
              id: nextTokenId++,
              tokenHash: data.tokenHash,
              userId: data.userId,
              expiresAt: data.expiresAt,
              revokedAt: null,
            };
            refreshTokens.push(record);
            return Promise.resolve(record);
          },
        ),
        findUnique: jest.fn(({ where }: { where: { tokenHash: string } }) => {
          const found = refreshTokens.find(
            (t) => t.tokenHash === where.tokenHash,
          );
          if (!found) return Promise.resolve(null);
          const user = users.find((u) => u.id === found.userId);
          return Promise.resolve({ ...found, user });
        }),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: {
              id?: number;
              userId?: number;
              tokenHash?: string;
              revokedAt?: null;
            };
            data: { revokedAt: Date };
          }) => {
            let count = 0;
            for (const token of refreshTokens) {
              const idMatch = where.id === undefined || token.id === where.id;
              const userIdMatch =
                where.userId === undefined || token.userId === where.userId;
              const hashMatch =
                where.tokenHash === undefined ||
                token.tokenHash === where.tokenHash;
              const revokedMatch =
                where.revokedAt === undefined ||
                token.revokedAt === where.revokedAt;

              if (idMatch && userIdMatch && hashMatch && revokedMatch) {
                token.revokedAt = data.revokedAt;
                count += 1;
              }
            }
            return Promise.resolve({ count });
          },
        ),
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
      },
    };

    prismaMock = {
      ...txClient,
      $transaction: jest.fn((cb: (tx: typeof txClient) => Promise<unknown>) =>
        cb(txClient),
      ),
    } as unknown as Partial<PrismaService>;

    const configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          JWT_ACCESS_SECRET: 'unit-test-access-secret-1234',
          JWT_REFRESH_SECRET: 'unit-test-refresh-secret-5678',
          JWT_ACCESS_EXPIRES_IN: '15m',
          JWT_REFRESH_EXPIRES_IN: '7d',
          NODE_ENV: 'test',
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    authService = new AuthService(
      prismaMock as PrismaService,
      new JwtService(),
      configService,
    );
  });

  it('hashes and verifies passwords safely with timingSafeEqual', async () => {
    const hash = await hashPassword('StrongPass123!');
    expect(hash).toContain(':');
    await expect(verifyPassword('StrongPass123!', hash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPass', hash)).resolves.toBe(false);
    await expect(verifyPassword('StrongPass123!', 'malformed')).resolves.toBe(
      false,
    );
  });

  it('registers a user, hashes password, and rejects duplicate emails', async () => {
    const result = await authService.register({
      email: '  Alex@Example.com ',
      name: 'Alex',
      password: 'Password123!',
    });

    expect(result.user).toEqual({
      id: 1,
      email: 'alex@example.com',
      name: 'Alex',
      role: 'USER',
    });
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(users[0].passwordHash).not.toBe('Password123!');
    expect(refreshTokens).toHaveLength(1);
    expect(refreshTokens[0].tokenHash).toBe(hashToken(result.refreshToken));

    await expect(
      authService.register({
        email: 'alex@example.com',
        name: 'Duplicate',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('logs in with valid credentials and rejects wrong password', async () => {
    await authService.register({
      email: 'demo@inventory.local',
      name: 'Demo User',
      password: 'Demo1234!',
    });

    const loginResult = await authService.login({
      email: 'DEMO@inventory.local',
      password: 'Demo1234!',
    });

    expect(loginResult.user.email).toBe('demo@inventory.local');
    expect(loginResult.accessToken).toBeTruthy();

    await expect(
      authService.login({
        email: 'demo@inventory.local',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rotates refresh tokens, detects replay of revoked token, and revokes all user sessions', async () => {
    const initial = await authService.register({
      email: 'rotate@example.com',
      name: 'Rotate User',
      password: 'Password123!',
    });

    const rotated = await authService.refresh(initial.refreshToken);
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    await expect(authService.refresh(initial.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );

    // Reuse detection must also revoke the rotated token
    await expect(authService.refresh(rotated.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('revokes refresh token on logout and rejects subsequent refresh', async () => {
    const initial = await authService.register({
      email: 'logout@example.com',
      name: 'Logout User',
      password: 'Password123!',
    });

    await authService.logout(initial.refreshToken);

    await expect(authService.refresh(initial.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies valid access tokens and rejects refresh tokens used as access tokens', async () => {
    const initial = await authService.register({
      email: 'verify@example.com',
      name: 'Verify User',
      password: 'Password123!',
    });

    const verified = await authService.verifyAccessToken(initial.accessToken);
    expect(verified).toEqual({
      id: 1,
      email: 'verify@example.com',
      name: 'Verify User',
      role: 'USER',
    });

    await expect(
      authService.verifyAccessToken(initial.refreshToken),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('updates user profile, returns fresh JWT, and rejects empty or duplicate email', async () => {
    const first = await authService.register({
      email: 'one@example.com',
      name: 'User One',
      password: 'Password123!',
    });
    await authService.register({
      email: 'two@example.com',
      name: 'User Two',
      password: 'Password123!',
    });

    await expect(authService.updateProfile(first.user.id, {})).rejects.toThrow(
      BadRequestException,
    );

    await expect(
      authService.updateProfile(first.user.id, { email: 'two@example.com' }),
    ).rejects.toThrow(ConflictException);

    const updated = await authService.updateProfile(first.user.id, {
      name: '  Updated Name  ',
      email: '  UPDATED@Example.com ',
    });

    expect(updated.user).toEqual({
      id: 1,
      email: 'updated@example.com',
      name: 'Updated Name',
      role: 'USER',
    });

    const verified = await authService.verifyAccessToken(updated.accessToken);
    expect(verified).toEqual(updated.user);
  });

  it('changes password, revokes prior refresh tokens, and rejects wrong current password', async () => {
    const initial = await authService.register({
      email: 'pw@example.com',
      name: 'Password User',
      password: 'OldPassword123!',
    });

    await expect(
      authService.changePassword(initial.user.id, {
        currentPassword: 'WrongPassword!',
        newPassword: 'NewPassword123!',
      }),
    ).rejects.toThrow(BadRequestException);

    const changed = await authService.changePassword(initial.user.id, {
      currentPassword: 'OldPassword123!',
      newPassword: 'NewPassword123!',
    });

    expect(changed.accessToken).toBeTruthy();
    expect(changed.refreshToken).not.toBe(initial.refreshToken);

    await expect(authService.refresh(changed.refreshToken)).resolves.toEqual(
      expect.objectContaining({
        user: initial.user,
      }),
    );

    await expect(authService.refresh(initial.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );

    const loggedIn = await authService.login({
      email: 'pw@example.com',
      password: 'NewPassword123!',
    });
    expect(loggedIn.user.id).toBe(initial.user.id);
  });
});
