import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles } from '../common/decorators';
import { PageQuery } from '../common/pagination.dto';
import type { User } from '../database/models';
import { CreatePortfolioDto, PublishDto, UpdatePortfolioDto } from './portfolio.dto';
import { PortfolioService } from './portfolio.service';

@ApiTags('portfolio')
@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly service: PortfolioService) {}

  @Public() @Get('public') @Throttle({ default: { limit: 60, ttl: 60_000 } })
  publicList(@Query() q: PageQuery) {
    return this.service.publicList(q.page, q.limit, q.q);
  }

  @Public() @Get('public/:slug') @Throttle({ default: { limit: 60, ttl: 60_000 } })
  publicItem(@Param('slug') slug: string) {
    return this.service.publicBySlug(slug);
  }

  @Get('mine') @Roles('student')
  mine(@CurrentUser() user: User) {
    return this.service.mine(user);
  }

  @Post() @Roles('student')
  create(@CurrentUser() user: User, @Body() dto: CreatePortfolioDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id') @Roles('student', 'admin')
  update(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: UpdatePortfolioDto) {
    return this.service.update(id, user, dto);
  }

  @Post(':id/publish') @HttpCode(201) @Roles('student')
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: PublishDto) {
    return this.service.publish(id, user, dto);
  }

  @Post(':id/unpublish') @HttpCode(200) @Roles('student', 'admin')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.unpublish(id, user);
  }

  @Delete(':id') @HttpCode(204) @Roles('student', 'admin')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.remove(id, user);
  }
}
