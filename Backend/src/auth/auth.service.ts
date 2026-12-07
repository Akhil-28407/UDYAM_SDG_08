import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { DbService, isDuplicateKey } from '../database/db.service';
import { MigrationsService } from '../database/migrations.service';
import type { OtpCode, User } from '../database/models';
import { MailService, isUndeliverable } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { cleanList } from '../common/util';
import { OnboardingDto, UpdateProfileDto } from './auth.dto';

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger('Auth');
  private readonly ttlMinutes: number;
  private readonly maxAttempts: number;
  private readonly resendSeconds: number;

  constructor(
    private readonly db: DbService,
    private readonly migrations: MigrationsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {
    this.ttlMinutes = Number(config.get('OTP_TTL_MINUTES') ?? 10);
    this.maxAttempts = Number(config.get('OTP_MAX_ATTEMPTS') ?? 5);
    this.resendSeconds = Number(config.get('OTP_RESEND_SECONDS') ?? 45);
  }

  /** Ensure the configured administrator account exists. */
  async onModuleInit() {
    await this.migrations.ready;
    if (this.previewEnabled && this.config.get('NODE_ENV') === 'production') {
      this.logger.warn(`Preview logins are ON in production for @${this.previewDomain} demo accounts. Unset PREVIEW_LOGIN_ALLOW_PRODUCTION before real users join.`);
    }
    const email = (this.config.get<string>('ADMIN_EMAIL') || '').trim().toLowerCase();
    if (!email) return;
    const existing = await this.db.findOne<User>(this.db.users, { email });
    if (!existing) {
      await this.db.create<User>(this.db.users, { email, name: this.config.get('ADMIN_NAME') || 'Platform Admin', role: 'admin', status: 'active', organization: 'UDYAM' });
      this.logger.log(`Administrator account created for ${email}.`);
    } else if (existing.role !== 'admin' || existing.status !== 'active') {
      await this.db.users.updateOne({ _id: existing.id }, { $set: { role: 'admin', status: 'active' } });
    }
  }

  /**
   * Preview logins: one-click sign-in for the seeded demo accounts, for local testing only.
   * Off unless PREVIEW_LOGIN=true, always off when NODE_ENV=production, and limited to
   * addresses on PREVIEW_LOGIN_DOMAIN (synthetic demo data), so real accounts still need an OTP.
   */
  get previewDomain() {
    return (this.config.get<string>('PREVIEW_LOGIN_DOMAIN') || 'udyam.test').trim().toLowerCase().replace(/^@/, '');
  }

  /**
   * Development: PREVIEW_LOGIN=true. Production (e.g. a public Vercel demo): additionally requires
   * PREVIEW_LOGIN_ALLOW_PRODUCTION=true — a deliberate second switch. Always limited to PREVIEW_LOGIN_DOMAIN.
   */
  get previewEnabled() {
    if (this.config.get('PREVIEW_LOGIN') !== 'true') return false;
    return this.config.get('NODE_ENV') !== 'production' || this.config.get('PREVIEW_LOGIN_ALLOW_PRODUCTION') === 'true';
  }

  async previewAccounts() {
    if (!this.previewEnabled) return { enabled: false, accounts: [] };
    const domain = this.previewDomain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const users = await this.db.find<User>(this.db.users, { email: { $regex: `@${domain}$` }, anonymizedAt: null }, { sort: { email: 1 } });
    const order = { admin: 0, partner: 1, reviewer: 2, student: 3 } as Record<string, number>;
    const accounts = users
      .map((u) => ({ email: u.email, name: u.name, role: u.role, status: u.status, organization: u.organization, headline: u.headline }))
      .sort((a, b) => (order[a.role ?? ''] ?? 9) - (order[b.role ?? ''] ?? 9) || a.email.localeCompare(b.email));
    return { enabled: true, domain: this.previewDomain, accounts };
  }

  async previewLogin(email: string) {
    if (!this.previewEnabled) throw new NotFoundException();
    if (!email.endsWith(`@${this.previewDomain}`)) throw new ForbiddenException('Preview login only works for demo accounts.');
    const user = await this.db.findOne<User>(this.db.users, { email });
    if (!user) throw new NotFoundException('No demo account with that email. Run `npm run seed`.');
    if (user.status === 'suspended') throw new BadRequestException('This account is suspended. Contact the platform administrator.');
    user.lastLoginAt = new Date();
    await this.db.users.updateOne({ _id: user.id }, { $set: { lastLoginAt: user.lastLoginAt } });
    await this.audit.record(user, 'auth.preview_login', 'user', user.id);
    return { user, token: await this.jwt.signAsync({ sub: user.id }) };
  }

  private hash(email: string, code: string) {
    return createHmac('sha256', this.config.getOrThrow('JWT_SECRET')).update(`${email}:${code}`).digest('hex');
  }

  async requestOtp(email: string, ip?: string) {
    if (process.env.NODE_ENV === 'production' && isUndeliverable(email)) {
      // Reserved demo domains can never receive mail — say so instead of leaving the person waiting.
      const hint = this.previewEnabled ? ' Use the preview logins below.' : '';
      throw new BadRequestException({ message: `This address can't receive email.${hint}`, fields: { email: `This address can't receive email.${hint}` } });
    }
    const recent = await this.db.findOne<OtpCode>(this.db.otps, { email, consumedAt: null }, { createdAt: -1 });
    if (recent) {
      const waitMs = recent.createdAt.getTime() + this.resendSeconds * 1000 - Date.now();
      if (waitMs > 0) {
        const retryAfter = Math.ceil(waitMs / 1000);
        throw new HttpException({ message: `Please wait ${retryAfter}s before requesting another code.`, retryAfter }, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    await this.db.otps.updateMany({ email, consumedAt: null }, { $set: { consumedAt: new Date() } });

    const user = await this.db.findOne<User>(this.db.users, { email });
    const base = { sent: true, email, expiresInSeconds: this.ttlMinutes * 60, resendInSeconds: this.resendSeconds, delivery: this.mail.isConsoleMode || (isUndeliverable(email) && process.env.NODE_ENV !== 'production') ? 'console' : 'email' };
    // Suspended accounts get the same response (no account enumeration) but no code.
    if (user?.status === 'suspended') return base;

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.db.otps.create({ email, codeHash: this.hash(email, code), expiresAt: new Date(Date.now() + this.ttlMinutes * 60_000), requestIp: ip ?? null });
    try {
      await this.mail.sendOtp(email, code, this.ttlMinutes);
    } catch (error) {
      this.logger.error(`OTP email to ${email} failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException('We could not send the email right now. Please try again in a minute.');
    }
    return base;
  }

  async verifyOtp(email: string, code: string) {
    const otp = await this.db.findOne<OtpCode>(this.db.otps, { email, consumedAt: null, expiresAt: { $gt: new Date() } }, { createdAt: -1 });
    if (!otp) throw new BadRequestException({ message: 'This code has expired. Request a new one.', fields: { code: 'Code expired — request a new one.' } });
    if (otp.attempts >= this.maxAttempts) {
      await this.db.otps.updateOne({ _id: otp.id }, { $set: { consumedAt: new Date() } });
      throw new HttpException({ message: 'Too many incorrect attempts. Request a new code.' }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const expected = Buffer.from(otp.codeHash, 'hex');
    const actual = Buffer.from(this.hash(email, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      await this.db.otps.updateOne({ _id: otp.id }, { $inc: { attempts: 1 } });
      const left = this.maxAttempts - otp.attempts - 1;
      throw new BadRequestException({ message: 'That code is not correct.', fields: { code: left > 0 ? `Incorrect code — ${left} attempt${left === 1 ? '' : 's'} left.` : 'Incorrect code. Request a new one.' } });
    }
    // Consume atomically: a code can only ever be used once, even under concurrent requests.
    const consumed = await this.db.otps.updateOne({ _id: otp.id, consumedAt: null }, { $set: { consumedAt: new Date() } });
    if (!consumed.modifiedCount) throw new BadRequestException({ message: 'This code has already been used. Request a new one.', fields: { code: 'Code already used — request a new one.' } });

    let user = await this.db.findOne<User>(this.db.users, { email });
    const isNew = !user;
    if (!user) {
      try {
        user = await this.db.create<User>(this.db.users, { email, status: 'onboarding' });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        user = (await this.db.findOne<User>(this.db.users, { email }))!;
      }
    }
    if (user.status === 'suspended') throw new BadRequestException('This account is suspended. Contact the platform administrator.');
    user.lastLoginAt = new Date();
    await this.db.users.updateOne({ _id: user.id }, { $set: { lastLoginAt: user.lastLoginAt } });
    await this.audit.record(user, isNew ? 'auth.signup' : 'auth.login', 'user', user.id);
    return { user, token: await this.jwt.signAsync({ sub: user.id }) };
  }

  async completeOnboarding(user: User, dto: OnboardingDto) {
    user.name = dto.name;
    user.role = dto.role;
    user.organization = dto.organization || null;
    user.headline = dto.headline || null;
    // Least privilege: client and reviewer roles need administrator approval before they can act.
    user.status = dto.role === 'student' ? 'active' : 'pending';
    await this.db.users.updateOne({ _id: user.id }, { $set: { name: user.name, role: user.role, organization: user.organization, headline: user.headline, status: user.status } });
    await this.audit.record(user, 'user.onboarded', 'user', user.id, { role: dto.role });
    if (user.status === 'pending') {
      await this.notifications.notifyAdmins('Role approval needed', `${user.name} (${user.email}) asked to join as ${dto.role === 'partner' ? 'a client partner' : 'a reviewer'}.`, '/admin?tab=people');
    }
    return user;
  }

  async updateProfile(user: User, dto: UpdateProfileDto) {
    Object.assign(user, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.organization !== undefined && { organization: dto.organization || null }),
      ...(dto.headline !== undefined && { headline: dto.headline || null }),
      ...(dto.skills !== undefined && { skills: cleanList(dto.skills) }),
      ...(dto.locale !== undefined && { locale: dto.locale }),
    });
    await this.db.users.updateOne({ _id: user.id }, { $set: { name: user.name, organization: user.organization, headline: user.headline, skills: user.skills, locale: user.locale } });
    await this.audit.record(user, 'user.profile_updated', 'user', user.id);
    return user;
  }
}
