import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Roles } from '../common/decorators';
import { ROLES, USER_STATUSES } from '../common/enums';
import { DbService, like } from '../database/db.service';
import type { User } from '../database/models';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';

class UserQuery {
  @IsOptional() @IsIn([...ROLES, 'all']) role?: string;
  @IsOptional() @IsIn([...USER_STATUSES, 'all']) status?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
class UpdateUserDto {
  @IsOptional() @IsIn(ROLES) role?: (typeof ROLES)[number];
  @IsOptional() @IsIn(['active', 'suspended']) status?: 'active' | 'suspended';
}

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Approved reviewers a client can assign to a brief (no contact details). */
  @Get('reviewers') @Roles('partner', 'admin')
  async reviewers() {
    const rows = await this.db.find<User>(this.db.users, { role: 'reviewer', status: 'active' }, { sort: { name: 1 } });
    return rows.map(u => ({ id: u.id, name: u.name, organization: u.organization, headline: u.headline }));
  }

  @Get() @Roles('admin')
  async list(@Query() q: UserQuery) {
    const filter: Record<string, unknown> = {};
    if (q.role && q.role !== 'all') filter.role = q.role;
    if (q.status && q.status !== 'all') filter.status = q.status;
    if (q.q) filter.$or = [{ name: like(q.q) }, { email: like(q.q) }, { organization: like(q.q) }];
    return this.db.find<User>(this.db.users, filter, { sort: { createdAt: -1 }, limit: 300 });
  }

  private async find(id: string) {
    const u = await this.db.findById<User>(this.db.users, id);
    if (!u) throw new NotFoundException('User not found.');
    return u;
  }

  @Post(':id/approve') @HttpCode(200) @Roles('admin')
  async approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: User) {
    const u = await this.find(id);
    const res = await this.db.users.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'active' } });
    if (!res.modifiedCount) throw new BadRequestException('This account is not awaiting approval.');
    u.status = 'active';
    await this.audit.record(admin, 'user.approved', 'user', id, { role: u.role });
    await this.notifications.notify([u.id], 'Your account is approved', `You can now use UDYAM as ${u.role === 'partner' ? 'a client partner' : 'a reviewer'}.`, '/dashboard', { email: true });
    return u;
  }

  @Post(':id/decline') @HttpCode(200) @Roles('admin')
  async decline(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: User) {
    const u = await this.find(id);
    const res = await this.db.users.updateOne({ _id: id, status: 'pending' }, { $set: { role: 'student', status: 'active' } });
    if (!res.modifiedCount) throw new BadRequestException('This account is not awaiting approval.');
    Object.assign(u, { role: 'student', status: 'active' });
    await this.audit.record(admin, 'user.role_declined', 'user', id);
    await this.notifications.notify([u.id], 'Role request not approved', 'Your request for a staff role was not approved. You can continue as a student.', '/dashboard', { email: true });
    return u;
  }

  @Patch(':id') @Roles('admin')
  async update(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: User, @Body() dto: UpdateUserDto) {
    if (id === admin.id) throw new ForbiddenException('You cannot change your own role or status.');
    const u = await this.find(id);
    if (u.anonymizedAt) throw new BadRequestException('This account has been anonymised.');
    Object.assign(u, dto);
    await this.db.users.updateOne({ _id: id }, { $set: { ...dto } });
    await this.audit.record(admin, 'user.updated', 'user', id, { ...dto });
    return u;
  }

  /**
   * Approved deletion process (privacy NFR): pseudonymise a person's account instead of hard-deleting it,
   * so accepted reviews, team records and audit history stay intact while personal data is removed.
   * Public portfolio items are unpublished, notifications and sign-in codes are deleted, and sign-in is disabled.
   */
  @Post(':id/anonymize') @HttpCode(200) @Roles('admin')
  async anonymize(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() admin: User) {
    if (id === admin.id) throw new ForbiddenException('You cannot anonymise your own account.');
    const u = await this.find(id);
    if (u.anonymizedAt) throw new BadRequestException('This account has already been anonymised.');
    const code = id.slice(0, 8).toUpperCase();
    await this.db.users.updateOne({ _id: id }, { $set: {
      email: `deleted-${id}@invalid.udyam`, name: `Former member ${code}`, organization: null, headline: null, skills: null,
      status: 'suspended', lastLoginAt: null, anonymizedAt: new Date(),
    } });
    const [unpublished] = await Promise.all([
      this.db.portfolio.updateMany({ ownerId: id, publicStatus: 'public' }, { $set: { publicStatus: 'private' } }),
      this.db.notifications.deleteMany({ userId: id }),
      this.db.otps.deleteMany({ email: u.email }),
      this.db.interests.deleteMany({ userId: id }),
    ]);
    await this.audit.record(admin, 'user.anonymized', 'user', id, { portfolioUnpublished: unpublished.modifiedCount });
    return { id, name: `Former member ${code}`, status: 'suspended', anonymized: true };
  }
}
