import { Injectable } from '@nestjs/common';
import { DbService } from '../database/db.service';
import type { Notification, User } from '../database/models';
import { MailService } from '../mail/mail.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly db: DbService, private readonly mail: MailService) {}

  /** In-app notification for each recipient, plus an optional email. */
  async notify(userIds: (string | null | undefined)[], title: string, body: string, href: string, opts: { email?: boolean; exclude?: string } = {}) {
    const ids = [...new Set(userIds.filter((id): id is string => !!id && id !== opts.exclude))];
    if (!ids.length) return;
    await this.db.notifications.insertMany(ids.map(userId => ({ userId, title, body, href })));
    if (opts.email) {
      const recipients = await this.db.find<User>(this.db.users, { _id: { $in: ids }, anonymizedAt: null });
      recipients.forEach(u => this.mail.notify(u.email, title, body, href));
    }
  }

  async notifyAdmins(title: string, body: string, href: string) {
    const admins = await this.db.find<User>(this.db.users, { role: 'admin', status: 'active' });
    await this.notify(admins.map(a => a.id), title, body, href);
  }

  list(userId: string) {
    return this.db.find<Notification>(this.db.notifications, { userId }, { sort: { createdAt: -1 }, limit: 30 });
  }

  unreadCount(userId: string) {
    return this.db.notifications.countDocuments({ userId, readAt: null });
  }

  async markRead(userId: string, id?: string) {
    await this.db.notifications.updateMany(id ? { _id: id, userId } : { userId, readAt: null }, { $set: { readAt: new Date() } });
  }
}
