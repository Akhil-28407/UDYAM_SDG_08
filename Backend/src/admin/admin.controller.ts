import { Controller, Get, Header, NotFoundException, Param, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../common/decorators';
import { PageQuery } from '../common/pagination.dto';
import type { User } from '../database/models';
import { AdminService } from './admin.service';

class AuditQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(40) entity?: string;
}

@ApiTags('admin')
@Controller()
export class AdminController {
  constructor(private readonly service: AdminService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: User) {
    return this.service.dashboard(user);
  }

  @Get('admin/stats') @Roles('admin', 'reviewer')
  stats() {
    return this.service.stats();
  }

  @Get('admin/audit') @Roles('admin')
  audit(@Query() q: AuditQuery) {
    return this.service.auditLog(q.page, Math.min(q.limit, 50), q.entity);
  }

  @Get('admin/export/:dataset') @Roles('admin')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(@Param('dataset') dataset: string, @Res() res: Response) {
    const body = await this.service.export(dataset);
    if (body === null) throw new NotFoundException('Unknown dataset.');
    res.setHeader('Content-Disposition', `attachment; filename="udyam-${dataset}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(body);
  }
}
