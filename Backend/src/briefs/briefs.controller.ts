import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../common/decorators';
import type { User } from '../database/models';
import { BriefQuery, CreateBriefDto, ModerateBriefDto, UpdateBriefDto } from './briefs.dto';
import { BriefsService } from './briefs.service';

@ApiTags('briefs')
@Controller('briefs')
export class BriefsController {
  constructor(private readonly service: BriefsService) {}

  @Public() @Get()
  catalogue(@Query() q: BriefQuery) {
    return this.service.catalogue(q);
  }

  @Get('manage') @Roles('partner', 'reviewer', 'admin')
  mine(@CurrentUser() user: User, @Query() q: BriefQuery) {
    return this.service.mine(user, q);
  }

  @Public() @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: User) {
    return this.service.detail(id, user?.status === 'active' ? user : undefined);
  }

  @Post() @Roles('partner', 'admin')
  create(@CurrentUser() user: User, @Body() dto: CreateBriefDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id') @Roles('partner', 'admin')
  update(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: UpdateBriefDto) {
    return this.service.update(id, user, dto);
  }

  @Post(':id/submit') @HttpCode(200) @Roles('partner', 'admin')
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.submit(id, user);
  }

  @Post(':id/moderate') @HttpCode(200) @Roles('admin')
  moderate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: ModerateBriefDto) {
    return this.service.moderate(id, user, dto);
  }

  @Post(':id/close') @HttpCode(200) @Roles('partner', 'admin')
  close(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.close(id, user);
  }

  @Delete(':id') @HttpCode(204) @Roles('partner', 'admin')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.remove(id, user);
  }
}
