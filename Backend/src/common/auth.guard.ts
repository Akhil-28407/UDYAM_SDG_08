import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { DbService } from '../database/db.service';
import type { User } from '../database/models';
import { IS_PUBLIC, ROLES_KEY, STATUSES_KEY } from './decorators';
import type { Role, UserStatus } from './enums';

export const SESSION_COOKIE = 'udyam_session';

export function readToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return (req as Request & { cookies?: Record<string, string> }).cookies?.[SESSION_COOKIE];
}

/**
 * Global guard: authenticates the session (cookie or bearer), reloads the user from the DB on every
 * request so role/suspension changes take effect immediately, then enforces @Roles and account status.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly db: DbService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    const req = ctx.switchToHttp().getRequest<Request & { user?: User }>();
    const token = readToken(req);

    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
        const user = await this.db.findById<User>(this.db.users, payload.sub);
        if (user && user.status !== 'suspended') req.user = user;
      } catch {
        /* invalid or expired token: treated as anonymous */
      }
    }

    if (isPublic) return true;
    const user = req.user;
    if (!user) throw new UnauthorizedException('Please sign in to continue.');

    const statuses = this.reflector.getAllAndOverride<UserStatus[]>(STATUSES_KEY, targets) ?? ['active'];
    if (!statuses.includes(user.status)) {
      throw new ForbiddenException(
        user.status === 'onboarding'
          ? 'Complete your profile to continue.'
          : user.status === 'pending'
            ? 'Your account is awaiting approval by an administrator.'
            : 'Your account cannot perform this action.',
      );
    }

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this action.');
    }
    return true;
  }
}
