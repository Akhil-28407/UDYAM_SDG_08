import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RequestOtpDto {
  @ApiProperty({ example: 'student@kluniversity.in' })
  @Transform(lower) @IsEmail({}, { message: 'Enter a valid email address.' }) @MaxLength(254)
  email: string;
}

export class VerifyOtpDto extends RequestOtpDto {
  @ApiProperty({ example: '482913' })
  @IsString() @Length(6, 6, { message: 'The code has 6 digits.' }) @Matches(/^\d{6}$/, { message: 'The code has 6 digits.' })
  code: string;
}

export class OnboardingDto {
  @Transform(trim) @IsString() @MinLength(2, { message: 'Enter your full name.' }) @MaxLength(120)
  name: string;

  @ApiProperty({ enum: ['student', 'partner', 'reviewer'] })
  @IsIn(['student', 'partner', 'reviewer'], { message: 'Choose how you will use UDYAM.' })
  role: 'student' | 'partner' | 'reviewer';

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(160)
  organization?: string;

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(280)
  headline?: string;
}

export class UpdateProfileDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(160) organization?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(280) headline?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) skills?: string[];
  @IsOptional() @IsIn(['en', 'te']) locale?: string;
}

export class PreviewLoginDto extends RequestOtpDto {}
