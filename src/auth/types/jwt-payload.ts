export interface AccessTokenPayload {
  sub: number;
  email: string;
  name: string;
  role: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: number;
  jti: string;
  type: 'refresh';
}

export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string;
  role: string;
}

export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthenticatedUser;
}
