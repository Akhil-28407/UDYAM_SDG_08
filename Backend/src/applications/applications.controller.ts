import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../common/decorators';
import type { User } from '../database/models';
import { ApplicationQuery, ApplyDto, DecideApplicationDto } from './applications.dto';
import { ApplicationsService } from './applications.service';

@ApiTags('applications')
@Controller()
export class ApplicationsController {
  constructor(private readonly service: ApplicationsService) {}

  @Post('briefs/:id/applications') @Roles('student')
  apply(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: ApplyDto) {
    return this.service.apply(id, user, dto);
  }

  @Get('applications/mine') @Roles('student')
  mine(@CurrentUser() user: User) {
    return this.service.mine(user);
  }

  @Get('applications/queue') @Roles('reviewer', 'partner', 'admin')
  queue(@CurrentUser() user: User, @Query() q: ApplicationQuery) {
    return this.service.queue(user, q.status);
  }

  @Post('applications/:id/withdraw') @HttpCode(200) @Roles('student')
  withdraw(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.withdraw(id, user);
  }

  @Post('applications/:id/decision') @HttpCode(200) @Roles('reviewer', 'admin')
  decide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: DecideApplicationDto) {
    return this.service.decide(id, user, dto);
  }
}
