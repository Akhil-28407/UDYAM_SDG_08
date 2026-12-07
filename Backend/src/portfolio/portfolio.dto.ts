import { Transform } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsOptional, IsString, IsUrl, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { CONSENT_VERSION } from '../common/enums';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const urlOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export class CreatePortfolioDto {
  @IsUUID('4') workItemId: string;
  @Transform(trim) @IsString() @MinLength(5, { message: 'Give your case study a title.' }) @MaxLength(255) title: string;
  @Transform(trim) @IsString() @MinLength(40, { message: 'Summarise the outcome in at least 40 characters.' }) @MaxLength(4000) summary: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(3000) contribution?: string;
  @IsOptional() @Transform(urlOrNull) @ValidateIf((_, v) => v !== null) @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Use a full link starting with https://' }) sanitizedUrl?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) @MaxLength(40, { each: true }) skills?: string[];
}

export class UpdatePortfolioDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(5) @MaxLength(255) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(40) @MaxLength(4000) summary?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(3000) contribution?: string;
  @IsOptional() @Transform(urlOrNull) @ValidateIf((_, v) => v !== null) @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) sanitizedUrl?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) skills?: string[];
}

export class PublishDto {
  @IsBoolean() @Equals(true, { message: 'You must agree to the publication consent.' }) consent: boolean;
  @IsString() @Equals(CONSENT_VERSION, { message: 'The consent text has changed. Reload and review it again.' }) consentVersion: string;
}
