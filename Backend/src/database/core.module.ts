import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MODELS } from './models';
import { DbService } from './db.service';
import { MigrationsService } from './migrations.service';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsController } from '../notifications/notifications.controller';

/** Shared data access (MongoDB) and cross-cutting services (mail, audit trail, notifications). */
@Global()
@Module({
  imports: [MongooseModule.forFeature(MODELS.map(m => ({ name: m.name, schema: m.schema })))],
  controllers: [NotificationsController],
  providers: [DbService, MigrationsService, MailService, AuditService, NotificationsService],
  exports: [DbService, MigrationsService, MailService, AuditService, NotificationsService],
})
export class CoreModule {}
