import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../common/decorators';
import type { User } from '../database/models';
import { AddMilestoneDto, CheckInDto, CreateWorkItemDto, CriterionDto, ReviewDto, UpdateMilestoneDto, UpdateWorkItemDto, WorkItemQuery } from './work-items.dto';
import { WorkItemsService } from './work-items.service';

@ApiTags('work-items')
@Controller('work-items')
export class WorkItemsController {
  constructor(private readonly service: WorkItemsService) {}

  @Get()
  list(@CurrentUser() user: User, @Query() q: WorkItemQuery) {
    return this.service.list(user, q.status);
  }

  /** Create a team workspace from a published brief (assigned reviewer or admin). 201 {id, status, data}. */
  @Post() @Roles('reviewer', 'admin')
  create(@CurrentUser() user: User, @Body() dto: CreateWorkItemDto) {
    return this.service.create(user, dto);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.detail(id, user);
  }

  @Patch(':id') @Roles('student')
  update(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: UpdateWorkItemDto) {
    return this.service.update(id, user, dto);
  }

  @Patch(':id/criteria/:criterionId') @Roles('student')
  criterion(@Param('id', ParseUUIDPipe) id: string, @Param('criterionId') criterionId: string, @CurrentUser() user: User, @Body() dto: CriterionDto) {
    return this.service.setCriterion(id, criterionId, user, dto.met);
  }

  @Post(':id/milestones')
  addMilestone(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: AddMilestoneDto) {
    return this.service.addMilestone(id, user, dto);
  }

  @Patch(':id/milestones/:milestoneId') @Roles('student')
  updateMilestone(@Param('id', ParseUUIDPipe) id: string, @Param('milestoneId', ParseUUIDPipe) mid: string, @CurrentUser() user: User, @Body() dto: UpdateMilestoneDto) {
    return this.service.updateMilestone(id, mid, user, dto);
  }

  @Post(':id/check-ins')
  checkIn(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: CheckInDto) {
    return this.service.addCheckIn(id, user, dto);
  }

  @Post(':id/submit') @HttpCode(200) @Roles('student')
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.service.submit(id, user);
  }

  @Post(':id/reviews') @Roles('reviewer', 'admin')
  review(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User, @Body() dto: ReviewDto) {
    return this.service.review(id, user, dto);
  }
}
