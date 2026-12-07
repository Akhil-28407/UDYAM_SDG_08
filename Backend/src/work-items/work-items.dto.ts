import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { MILESTONE_STATES, REVIEW_DECISIONS } from '../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const urlOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
const URL_OPTS = { protocols: ['http', 'https'], require_protocol: true };
const URL_MSG = { message: 'Use a full link starting with https://' };

export class UpdateWorkItemDto {
  @IsOptional() @Transform(urlOrNull) @ValidateIf((_, v) => v !== null) @IsUrl(URL_OPTS, URL_MSG) @MaxLength(500) deliverableUrl?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(3000) handoverNote?: string;
}

export class CriterionDto {
  @IsBoolean() met: boolean;
}

export class AddMilestoneDto {
  @Transform(trim) @IsString() @MinLength(3, { message: 'Name the milestone.' }) @MaxLength(255) title: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Choose a due date.' }) dueDate: string;
}

export class UpdateMilestoneDto {
  @IsOptional() @IsIn(MILESTONE_STATES) state?: (typeof MILESTONE_STATES)[number];
  @IsOptional() @Transform(urlOrNull) @ValidateIf((_, v) => v !== null) @IsUrl(URL_OPTS, URL_MSG) @MaxLength(500) evidenceUrl?: string | null;
  @IsOptional() @Transform(trim) @IsString() @MinLength(3) @MaxLength(255) title?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) dueDate?: string;
}

export class CheckInDto {
  @Transform(trim) @IsString() @MinLength(5, { message: 'Write a short, useful update.' }) @MaxLength(3000) body: string;
  @IsOptional() @IsIn(['update', 'blocker', 'question']) kind?: 'update' | 'blocker' | 'question';
  @IsOptional() @IsUUID('4') milestoneId?: string;
}

export class CriterionAssessmentDto {
  @IsString() id: string;
  @IsBoolean() met: boolean;
}

export class ReviewDto {
  @IsIn(REVIEW_DECISIONS) decision: (typeof REVIEW_DECISIONS)[number];
  @Transform(trim) @IsString() @MinLength(20, { message: 'Leave specific, constructive feedback (at least 20 characters).' }) @MaxLength(5000) feedback: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CriterionAssessmentDto) criteria: CriterionAssessmentDto[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) rating?: number;
}

export class WorkItemQuery {
  @IsOptional() @IsIn(['in_progress', 'in_review', 'changes_requested', 'accepted', 'active', 'all']) status?: string;
}

export class CreateWorkItemDto {
  @IsUUID('4', { message: 'Choose a valid brief.' }) briefId: string;
}
