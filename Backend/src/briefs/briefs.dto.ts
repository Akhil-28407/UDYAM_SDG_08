import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { BRIEF_STATUSES, COMMITMENTS, CONFIDENTIALITY } from '../common/enums';
import { PageQuery } from '../common/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class MilestoneTemplateDto {
  @Transform(trim) @IsString() @MinLength(3, { message: 'Name each milestone.' }) @MaxLength(255) title: string;
  @Matches(DATE, { message: 'Use a valid date.' }) dueDate: string;
}

export class CreateBriefDto {
  @Transform(trim) @IsString() @MinLength(8, { message: 'Use a clear title of at least 8 characters.' }) @MaxLength(255) title: string;
  @Transform(trim) @IsString() @MinLength(2, { message: 'Enter the client organisation.' }) @MaxLength(160) organization: string;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) @Matches(/^[A-Za-z0-9-]+$/, { message: 'Use letters, numbers and dashes only.' }) clientCode: string;
  @Transform(trim) @IsString() @MinLength(30, { message: 'Describe the problem in at least 30 characters.' }) @MaxLength(5000) problem: string;
  @Transform(trim) @IsString() @MinLength(20, { message: 'Describe what is in and out of scope.' }) @MaxLength(5000) scope: string;
  @Transform(trim) @IsString() @MinLength(12, { message: 'Describe the specific handover.' }) @MaxLength(2000) deliverable: string;
  @IsArray() @ArrayMinSize(1, { message: 'Add at least one skill.' }) @ArrayMaxSize(12) @IsString({ each: true }) @MaxLength(40, { each: true }) skills: string[];
  @IsArray() @ArrayMinSize(1, { message: 'Add at least one acceptance criterion.' }) @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(300, { each: true }) acceptanceCriteria: string[];
  @IsArray() @ArrayMinSize(1, { message: 'Add at least one milestone.' }) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => MilestoneTemplateDto) milestoneTemplate: MilestoneTemplateDto[];
  @IsIn(COMMITMENTS) commitment: (typeof COMMITMENTS)[number];
  @Type(() => Number) @IsInt() @Min(1, { message: 'Effort must be at least 1 hour.' }) @Max(400) effortHours: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(8) teamSize: number;
  @Matches(DATE, { message: 'Choose the delivery date.' }) dueDate: string;
  @Matches(DATE, { message: 'Choose when applications close.' }) applyBy: string;
  @IsIn(CONFIDENTIALITY) confidentiality: (typeof CONFIDENTIALITY)[number];
  @IsOptional() @IsUUID('4', { message: 'Choose a reviewer.' }) reviewerId?: string;
}

export class UpdateBriefDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(8) @MaxLength(255) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(160) organization?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) @Matches(/^[A-Za-z0-9-]+$/) clientCode?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(30) @MaxLength(5000) problem?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(20) @MaxLength(5000) scope?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(12) @MaxLength(2000) deliverable?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsString({ each: true }) skills?: string[];
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(15) @IsString({ each: true }) acceptanceCriteria?: string[];
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => MilestoneTemplateDto) milestoneTemplate?: MilestoneTemplateDto[];
  @IsOptional() @IsIn(COMMITMENTS) commitment?: (typeof COMMITMENTS)[number];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(400) effortHours?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(8) teamSize?: number;
  @IsOptional() @Matches(DATE) dueDate?: string;
  @IsOptional() @Matches(DATE) applyBy?: string;
  @IsOptional() @IsIn(CONFIDENTIALITY) confidentiality?: (typeof CONFIDENTIALITY)[number];
  @IsOptional() @IsUUID('4') reviewerId?: string;
}

export class ModerateBriefDto {
  @IsIn(['approve', 'request_changes']) decision: 'approve' | 'request_changes';
  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) note?: string;
}

export class BriefQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) skill?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(COMMITMENTS) commitment?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(BRIEF_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['open', 'all']) availability?: 'open' | 'all';
}
