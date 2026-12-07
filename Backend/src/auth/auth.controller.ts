import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AllowStatuses, CurrentUser, Public } from '../common/decorators';
import { SESSION_COOKIE } from '../common/auth.guard';
import type { User } from '../database/models';
import { OnboardingDto, PreviewLoginDto, RequestOtpDto, UpdateProfileDto, VerifyOtpDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: ConfigService) {}

  private cookieOptions() {
    const days = Number(this.config.get('SESSION_DAYS') ?? 7);
    // Secure (HTTPS-only) cookies in production by default; COOKIE_SECURE=false only for a local HTTP demo.
    const secure = (this.config.get<string>('COOKIE_SECURE') ?? String(this.config.get('NODE_ENV') === 'production')) === 'true';
    return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/', maxAge: days * 86_400_000 };
  }

  /** Step 1 — email a 6-digit one-time code (SMTP). */
  @Public() @Post('otp/request') @HttpCode(200)
  @Throttle({ default: { limit: () => Number(process.env.OTP_RATE_LIMIT ?? 6), ttl: 600_000 } })
  request(@Body() dto: RequestOtpDto, @Req() req: Request) {
    return this.auth.requestOtp(dto.email, req.ip);
  }

  /** Step 2 — verify the code; sets an httpOnly session cookie and returns the user. */
  @Public() @Post('otp/verify') @HttpCode(200)
  @Throttle({ default: { limit: () => Number(process.env.OTP_RATE_LIMIT ?? 6) * 2, ttl: 600_000 } })
  async verify(@Body() dto: VerifyOtpDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.verifyOtp(dto.email, dto.code);
    res.cookie(SESSION_COOKIE, token, this.cookieOptions());
    return { user, token };
  }

  /** Dev only — lists the demo accounts that can use one-click preview login. */
  @Public() @Get('preview')
  previewAccounts() {
    return this.auth.previewAccounts();
  }

  /** Dev only — signs in to a demo account without an OTP (disabled in production). */
  @Public() @Post('preview/login') @HttpCode(200)
  @Throttle({ default: { limit: () => Number(process.env.OTP_RATE_LIMIT ?? 6) * 5, ttl: 600_000 } })
  async previewLogin(@Body() dto: PreviewLoginDto, @Res({ passthrough: true }) res: Response) {
    const { user, token } = await this.auth.previewLogin(dto.email);
    res.cookie(SESSION_COOKIE, token, this.cookieOptions());
    return { user, token };
  }

  @Get('me') @AllowStatuses('onboarding', 'pending', 'active')
  me(@CurrentUser() user: User) {
    return { user };
  }

  /** Step 3 (first sign-in only) — choose a role and complete the profile. */
  @Post('onboarding') @AllowStatuses('onboarding')
  async onboarding(@CurrentUser() user: User, @Body() dto: OnboardingDto) {
    return { user: await this.auth.completeOnboarding(user, dto) };
  }

  @Patch('profile') @AllowStatuses('pending', 'active')
  async profile(@CurrentUser() user: User, @Body() dto: UpdateProfileDto) {
    return { user: await this.auth.updateProfile(user, dto) };
  }

  @Public() @Post('logout') @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }
}
