import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsIn, IsOptional, IsString, IsUrl, IsUUID, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' && !value.trim() ? undefined : typeof value === 'string' ? value.trim() : value);

export class ApplyDto {
  @Transform(trim) @IsString() @MinLength(40, { message: 'Tell the reviewer how you would approach this (at least 40 characters).' }) @MaxLength(3000) motivation: string;
  @IsOptional() @Transform(emptyToUndefined) @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'Use a full link starting with https://' }) @MaxLength(500) sampleUrl?: string;
  @IsBoolean() @Equals(true, { message: 'Consent is required so the client and reviewer can read your application.' }) consentToShare: boolean;
}

export class DecideApplicationDto {
  @IsIn(['accept', 'decline']) decision: 'accept' | 'decline';
  @IsOptional() @Transform(trim) @IsString() @MaxLength(1000) note?: string;
  /** Join a specific existing team; omit to auto-place, or set newTeam to start a new one. */
  @IsOptional() @IsUUID('4') workItemId?: string;
  @IsOptional() @IsBoolean() newTeam?: boolean;
}

export class ApplicationQuery {
  @IsOptional() @IsIn(['pending', 'accepted', 'declined', 'withdrawn', 'all']) status?: string;
}
