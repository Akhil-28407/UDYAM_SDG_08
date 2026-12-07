import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { OPPORTUNITY_TYPES } from '../common/enums';
import { PageQuery } from '../common/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const emptyToUndef = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class CreateOpportunityDto {
  @Transform(trim) @IsString() @MinLength(5, { message: 'Add a clear title.' }) @MaxLength(255) title: string;
  @Transform(trim) @IsString() @MinLength(2, { message: 'Enter the organisation.' }) @MaxLength(160) organization: string;
  @IsIn(OPPORTUNITY_TYPES) type: (typeof OPPORTUNITY_TYPES)[number];
  @Transform(trim) @IsString() @MinLength(30, { message: 'Describe the opportunity and who it suits (30+ characters).' }) @MaxLength(4000) details: string;
  @Transform(trim) @IsUrl({ protocols: ['https', 'http'], require_protocol: true }, { message: 'Link to the official source (https://…).' }) @MaxLength(500) officialUrl: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) skills?: string[];
  @IsOptional() @Transform(emptyToUndef) @Matches(DATE, { message: 'Use a valid date.' }) closesOn?: string;
}

export class UpdateOpportunityDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(5) @MaxLength(255) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(160) organization?: string;
  @IsOptional() @IsIn(OPPORTUNITY_TYPES) type?: (typeof OPPORTUNITY_TYPES)[number];
  @IsOptional() @Transform(trim) @IsString() @MinLength(30) @MaxLength(4000) details?: string;
  @IsOptional() @IsUrl({ protocols: ['https', 'http'], require_protocol: true }) officialUrl?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) skills?: string[];
  @IsOptional() @Transform(emptyToUndef) @Matches(DATE) closesOn?: string;
}

export class VerifyOpportunityDto {
  @Matches(DATE, { message: 'Choose the next re-verification date.' }) reviewDue: string;
  @Transform(trim) @IsString() @MinLength(10, { message: 'Note how you verified the source (e.g. "Checked official careers page").' }) @MaxLength(1000) note: string;
}

export class InterestDto {
  @IsIn(['saved', 'applied']) status: 'saved' | 'applied';
  @IsBoolean() consentToTrack: boolean;
}

export class OpportunityQuery extends PageQuery {
  @IsOptional() @IsIn(OPPORTUNITY_TYPES) type?: string;
  @IsOptional() @IsIn(['draft', 'published', 'archived', 'all']) status?: string;
}
