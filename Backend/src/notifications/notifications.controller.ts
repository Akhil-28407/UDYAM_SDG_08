import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AllowStatuses, CurrentUser } from '../common/decorators';
import type { User } from '../database/models';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@AllowStatuses('active', 'pending')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  async list(@CurrentUser() user: User) {
    const [items, unread] = await Promise.all([this.service.list(user.id), this.service.unreadCount(user.id)]);
    return { items, unread };
  }

  @Post('read-all') @HttpCode(204)
  readAll(@CurrentUser() user: User) {
    return this.service.markRead(user.id);
  }

  @Post(':id/read') @HttpCode(204)
  read(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markRead(user.id, id);
  }
}
