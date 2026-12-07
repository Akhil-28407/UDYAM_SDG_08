import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { appUrl } from '../bootstrap';

/** Reserved / demo domains that can never receive mail (RFC 2606/6761); sending to them only causes bounces. */
const UNDELIVERABLE = /@([^@]+\.)?(test|invalid|localhost|local|example)$|@example\.(com|org|net)$/i;
export const isUndeliverable = (to: string) => UNDELIVERABLE.test(to.trim());

const escape = (value: string) =>
  value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Sends email over SMTP (nodemailer). When SMTP_HOST is empty the message is printed to the
 * server console instead, so local development and demos work without mail credentials.
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger('Mail');
  private transporter: Transporter | null = null;
  private from: string;
  private appUrl: string;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    this.appUrl = appUrl();
    // Gmail shortcut: GMAIL_USER + GMAIL_PASS (a Google App Password) configure smtp.gmail.com over TLS.
    const gmailUser = this.config.get<string>('GMAIL_USER');
    const host = this.config.get<string>('SMTP_HOST') || (gmailUser ? 'smtp.gmail.com' : '');
    const user = this.config.get<string>('SMTP_USER') || gmailUser;
    const pass = this.config.get<string>('SMTP_PASS') || this.config.get<string>('GMAIL_PASS');
    // Gmail rewrites the sender to the authenticated account, so default the From address to it.
    this.from = this.config.get('MAIL_FROM') || (user ? `UDYAM <${user}>` : 'UDYAM <no-reply@udyam.local>');
    if (!host) {
      this.logger.warn('SMTP is not configured — emails (including OTP codes) will be printed to this console.');
      return;
    }
    const port = Number(this.config.get('SMTP_PORT') ?? (gmailUser && !this.config.get('SMTP_HOST') ? 465 : 587));
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: String(this.config.get('SMTP_SECURE') ?? port === 465) === 'true',
      auth: user ? { user, pass } : undefined,
    });
    try {
      await this.transporter.verify();
      this.logger.log(`SMTP ready (${host}:${port}).`);
    } catch (error) {
      this.logger.error(`SMTP verification failed for ${host}:${port}: ${(error as Error).message}`);
    }
  }

  get isConsoleMode() {
    return !this.transporter;
  }

  private layout(heading: string, inner: string) {
    return `<!doctype html><html><body style="margin:0;background:#eef1ec;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1b211e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e6df">
<tr><td style="background:linear-gradient(135deg,#17332a,#336b52);padding:22px 28px;color:#fff;font-size:20px;font-weight:700;letter-spacing:.3px">udyam<span style="color:#d9ad55">.</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:20px;color:#1b211e">${escape(heading)}</h1>${inner}
</td></tr>
<tr><td style="padding:16px 28px;background:#f6f7f3;color:#727b75;font-size:12px">UDYAM · Skills-to-Portfolio and Client Delivery Platform. You received this because of activity on your account.</td></tr>
</table></td></tr></table></body></html>`;
  }

  async send(to: string, subject: string, text: string, html: string) {
    if (this.transporter && isUndeliverable(to)) {
      // Demo accounts (e.g. @udyam.test) can't receive mail: never send, to avoid bounces from the real mailbox.
      if (this.config.get('NODE_ENV') === 'production') { this.logger.warn(`Skipped email to undeliverable address ${to}.`); return; }
      this.logger.log(`\n──────── EMAIL (demo address, not sent) ────────\nTo: ${to}\nSubject: ${subject}\n\n${text}\n────────────────────────────────────────────────`);
      return;
    }
    if (!this.transporter) {
      this.logger.log(`\n──────── EMAIL (console mode) ────────\nTo: ${to}\nSubject: ${subject}\n\n${text}\n──────────────────────────────────────`);
      return;
    }
    await this.transporter.sendMail({ from: this.from, to, subject, text, html });
  }

  async sendOtp(to: string, code: string, minutes: number) {
    const digits = code
      .split('')
      .map(d => `<span style="display:inline-block;width:40px;height:48px;line-height:48px;margin:0 3px;border-radius:10px;background:#eef5f0;border:1px solid #c6dbcc;font-size:24px;font-weight:700;color:#17332a">${d}</span>`)
      .join('');
    const html = this.layout(
      'Your sign-in code',
      `<p style="margin:0 0 18px;color:#3c4540;line-height:1.6">Use this one-time code to sign in to UDYAM. It expires in <b>${minutes} minutes</b>.</p>
       <div style="text-align:center;margin:22px 0">${digits}</div>
       <p style="margin:0;color:#727b75;font-size:13px;line-height:1.6">If you didn't request this, you can safely ignore this email. Never share this code — UDYAM staff will never ask for it.</p>`,
    );
    await this.send(to, `${code} is your UDYAM sign-in code`, `Your UDYAM sign-in code is ${code}. It expires in ${minutes} minutes.`, html);
  }

  /** Best-effort notification email; failures are logged and never break the request. */
  notify(to: string, title: string, body: string, href: string) {
    const url = `${this.appUrl}${href}`;
    const html = this.layout(
      title,
      `<p style="margin:0 0 20px;color:#3c4540;line-height:1.6">${escape(body)}</p>
       <a href="${escape(url)}" style="display:inline-block;background:#295944;color:#fff;text-decoration:none;padding:11px 18px;border-radius:10px;font-weight:600">Open in UDYAM →</a>`,
    );
    this.send(to, title, `${body}\n\n${url}`, html).catch(err => this.logger.warn(`Notification email to ${to} failed: ${err.message}`));
  }
}
