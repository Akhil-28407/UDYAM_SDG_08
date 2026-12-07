import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role, UserStatus } from './enums';
import type { User } from '../database/models';

export const IS_PUBLIC = 'isPublic';
/** Route is reachable without a session. If a valid session exists, the user is still attached. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
/** Restrict a route to the given roles (enforced server-side by RolesGuard). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const STATUSES_KEY = 'statuses';
/** By default only `active` accounts may call a route. Use this to allow others (e.g. onboarding). */
export const AllowStatuses = (...statuses: UserStatus[]) => SetMetadata(STATUSES_KEY, statuses);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): User | undefined => {
  return ctx.switchToHttp().getRequest().user;
});
