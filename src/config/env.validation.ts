import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

export class EnvironmentVariables {
  @IsOptional()
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 4000;

  @IsOptional()
  @IsString()
  SERVICE_ROLE?: string;

  @IsOptional()
  @IsString()
  DATABASE_URL?: string;

  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS: string = 'http://localhost:3000';

  @IsOptional()
  @IsString()
  JWT_ACCESS_SECRET?: string;

  @IsOptional()
  @IsString()
  JWT_REFRESH_SECRET?: string;

  @IsOptional()
  @IsString()
  JWT_ACCESS_EXPIRES_IN: string = '15m';

  @IsOptional()
  @IsString()
  JWT_REFRESH_EXPIRES_IN: string = '7d';

  @IsOptional()
  @IsString()
  COOKIE_SECURE?: string;

  @IsOptional()
  @IsString()
  COOKIE_SAME_SITE?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_URL?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_CLOUD_NAME?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_KEY?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_API_SECRET?: string;

  @IsOptional()
  @IsString()
  CLOUDINARY_FOLDER?: string;
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const normalized: Record<string, unknown> = {
    ...config,
    PORT:
      config.PORT !== undefined && config.PORT !== ''
        ? Number(config.PORT)
        : 4000,
  };

  const validatedConfig = plainToInstance(EnvironmentVariables, normalized, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.toString()}`);
  }

  const isRealtimeOnly =
    (validatedConfig.SERVICE_ROLE ?? '').trim().toLowerCase() === 'realtime';

  if (
    validatedConfig.NODE_ENV !== NodeEnvironment.Test &&
    !isRealtimeOnly &&
    !validatedConfig.DATABASE_URL
  ) {
    throw new Error(
      'Environment validation failed: DATABASE_URL is required outside test mode.',
    );
  }

  if (validatedConfig.NODE_ENV === NodeEnvironment.Production) {
    const accessSecret = validatedConfig.JWT_ACCESS_SECRET?.trim() ?? '';
    const refreshSecret = validatedConfig.JWT_REFRESH_SECRET?.trim() ?? '';
    if (accessSecret.length < 16 || refreshSecret.length < 16) {
      throw new Error(
        'Environment validation failed: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (min 16 chars) are required in production.',
      );
    }
    if (accessSecret === refreshSecret) {
      throw new Error(
        'Environment validation failed: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.',
      );
    }
    const forbiddenPrefixes = ['dev-only-', 'local-dev-', 'change-me-'];
    if (
      forbiddenPrefixes.some(
        (prefix) =>
          accessSecret.startsWith(prefix) || refreshSecret.startsWith(prefix),
      )
    ) {
      throw new Error(
        'Environment validation failed: placeholder JWT secrets are not allowed in production.',
      );
    }
  }

  return validatedConfig;
}

export function parseCorsOrigins(rawOrigins: string | undefined): string[] {
  const source = rawOrigins ?? 'http://localhost:3000';
  return source
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
