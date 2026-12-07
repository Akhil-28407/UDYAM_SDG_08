import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '../common/decorators';
import type { User } from '../database/models';
import { CreateOpportunityDto, InterestDto, OpportunityQuery, UpdateOpportunityDto, VerifyOpportunityDto } from './opportunities.dto';
import { OpportunitiesService } from './opportunities.service';

@ApiTags('opportunities')
@Controller('opportunities')
export class OpportunitiesController {
  constructor(private readonly service: OpportunitiesService) {}

  @Public() @Get()
  list(@Query() q: OpportunityQuery, @CurrentUser() user?: User) {
    return this.service.list(q, user);
  }

  @Get('manage') @Roles('partner', 'reviewer', 'admin')
  manage(@CurrentUser() user: User, @Query() q: OpportunityQuery) {
    return this.service.manage(user, q);
  }

  @Get('mine') @Roles('student')
  mine(@CurrentUser() user: User) {
    return this.service.myInterests(user);
  }

  @Post() @Roles('partner', 'reviewer', 'admin')
  create(@CurrentUser() user: User, @Body() dto: CreateOpportunityDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id') @Roles('partner', 'reviewer', 'admin')
  update(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: UpdateOpportunityDto) {
    return this.service.update(id, user, dto);
  }

  @Post(':id/verify') @HttpCode(200) @Roles('reviewer', 'admin')
  verify(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: VerifyOpportunityDto) {
    return this.service.verify(id, user, dto);
  }

  @Post(':id/archive') @HttpCode(200) @Roles('partner', 'reviewer', 'admin')
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.archive(id, user);
  }

  @Post(':id/interest') @HttpCode(200) @Roles('student')
  interest(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: InterestDto) {
    return this.service.setInterest(id, user, dto);
  }

  @Delete(':id/interest') @Roles('student')
  removeInterest(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.removeInterest(id, user);
  }
}
