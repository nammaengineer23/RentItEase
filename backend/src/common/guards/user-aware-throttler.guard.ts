import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
} from '@nestjs/throttler';
import type { ThrottlerStorage } from '@nestjs/throttler';

@Injectable()
export class UserAwareThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions()
    options: ThrottlerModuleOptions,
    @InjectThrottlerStorage()
    storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    super(options, storageService, reflector);
  }

  protected async getTracker(request: Record<string, any>): Promise<string> {
    const authorization = request.headers?.authorization;
    const header = Array.isArray(authorization)
      ? authorization[0]
      : authorization;

    if (typeof header === 'string') {
      const match = /^Bearer\s+(.+)$/i.exec(header.trim());

      if (match?.[1]) {
        try {
          const payload = await this.jwtService.verifyAsync<{
            sub?: string;
          }>(match[1], {
            secret: this.configService.getOrThrow<string>(
              'JWT_ACCESS_SECRET',
            ),
          });

          if (
            typeof payload.sub === 'string' &&
            payload.sub.trim().length > 0
          ) {
            return `user:${payload.sub.trim()}`;
          }
        } catch {
          // Invalid or expired tokens use the IP fallback.
          // Protected routes still reject them in JwtAuthGuard.
        }
      }
    }

    const ip =
      typeof request.ip === 'string' && request.ip.length > 0
        ? request.ip
        : request.socket?.remoteAddress || 'unknown';

    return `ip:${ip}`;
  }
}
