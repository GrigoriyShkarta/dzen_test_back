import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import {
  AuthResponseDto,
  AuthUserDto,
  LogoutResponseDto,
} from './dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import type { AuthenticatedUser } from './types/jwt-payload';

function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[REFRESH_TOKEN_COOKIE];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Register a new user and issue access JWT + httpOnly refresh cookie',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiConflictResponse({ description: 'Email already registered' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.register(dto);
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.accessToken,
      this.authService.getAccessCookieOptions(),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.refreshToken,
      this.authService.getRefreshCookieOptions(result.refreshExpiresAt),
    );
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Sign in with email/password and issue access JWT + httpOnly refresh cookie',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.login(dto);
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.accessToken,
      this.authService.getAccessCookieOptions(),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.refreshToken,
      this.authService.getRefreshCookieOptions(result.refreshExpiresAt),
    );
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE)
  @ApiOperation({
    summary: 'Rotate httpOnly refresh cookie and issue a fresh access JWT',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or revoked refresh cookie',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const rawRefreshToken = readRefreshCookie(req);
    if (!rawRefreshToken) {
      res.clearCookie(
        ACCESS_TOKEN_COOKIE,
        this.authService.getAccessCookieOptions(false),
      );
      res.clearCookie(
        REFRESH_TOKEN_COOKIE,
        this.authService.getRefreshCookieOptions(),
      );
      throw new UnauthorizedException('Refresh token cookie is missing');
    }

    try {
      const result = await this.authService.refresh(rawRefreshToken);
      res.cookie(
        ACCESS_TOKEN_COOKIE,
        result.accessToken,
        this.authService.getAccessCookieOptions(),
      );
      res.cookie(
        REFRESH_TOKEN_COOKIE,
        result.refreshToken,
        this.authService.getRefreshCookieOptions(result.refreshExpiresAt),
      );
      return {
        accessToken: result.accessToken,
        user: result.user,
      };
    } catch (error) {
      res.clearCookie(
        ACCESS_TOKEN_COOKIE,
        this.authService.getAccessCookieOptions(false),
      );
      res.clearCookie(
        REFRESH_TOKEN_COOKIE,
        this.authService.getRefreshCookieOptions(),
      );
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke refresh token from cookie and clear the httpOnly cookie',
  })
  @ApiOkResponse({ type: LogoutResponseDto })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponseDto> {
    const rawRefreshToken = readRefreshCookie(req);
    await this.authService.logout(rawRefreshToken);
    res.clearCookie(
      ACCESS_TOKEN_COOKIE,
      this.authService.getAccessCookieOptions(false),
    );
    res.clearCookie(
      REFRESH_TOKEN_COOKIE,
      this.authService.getRefreshCookieOptions(),
    );
    return { loggedOut: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile' })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  getMe(
    @CurrentUser() user: AuthenticatedUser | undefined,
  ): Promise<AuthUserDto> {
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return this.authService.getMe(user.id);
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update authenticated user profile (name / email)' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiBadRequestResponse({
    description: 'Validation failed or no fields provided',
  })
  @ApiConflictResponse({ description: 'Email already registered' })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: UpdateProfileDto,
  ): Promise<AuthResponseDto> {
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return this.authService.updateProfile(user.id, dto);
  }

  @Patch('password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Header('Pragma', 'no-cache')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change authenticated user password and rotate refresh cookie',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiBadRequestResponse({
    description: 'Current password incorrect or validation failed',
  })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const result = await this.authService.changePassword(user.id, dto);
    res.cookie(
      ACCESS_TOKEN_COOKIE,
      result.accessToken,
      this.authService.getAccessCookieOptions(),
    );
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      result.refreshToken,
      this.authService.getRefreshCookieOptions(result.refreshExpiresAt),
    );
    return {
      accessToken: result.accessToken,
      user: result.user,
    };
  }
}
