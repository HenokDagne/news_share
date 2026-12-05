import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AppealTargetType,
  RestrictionType,
  ViolationSeverity,
} from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export enum EnforcementActionOverride {
  AUTO = 'AUTO',
  WARNING = 'WARNING',
  STRIKE = 'STRIKE',
  FEATURE_RESTRICTION = 'FEATURE_RESTRICTION',
  SUSPENSION = 'SUSPENSION',
  PERMANENT_BAN = 'PERMANENT_BAN',
}

export class UpdateEnforcementPolicyDto {
  @ApiPropertyOptional({ example: 90 })
  @IsInt()
  @Min(1)
  @Max(730)
  @IsOptional()
  strikeExpirationDays?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsInt()
  @Min(1)
  @Max(10)
  @IsOptional()
  warningThreshold?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsInt()
  @Min(1)
  @Max(20)
  @IsOptional()
  featureRestrictionThreshold?: number;

  @ApiPropertyOptional({ example: 3 })
  @IsInt()
  @Min(1)
  @Max(30)
  @IsOptional()
  suspensionThreshold?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  permanentBanThreshold?: number;

  @ApiPropertyOptional({ example: 3 })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  defaultRestrictionDays?: number;

  @ApiPropertyOptional({ example: 7 })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  defaultSuspensionDays?: number;

  @ApiPropertyOptional({ enum: RestrictionType, isArray: true })
  @IsArray()
  @IsEnum(RestrictionType, { each: true })
  @IsOptional()
  defaultRestrictionTypes?: RestrictionType[];

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  warningLevels?: Record<string, any>;

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  severityRules?: Record<string, any>;

  @ApiPropertyOptional()
  @IsArray()
  @IsOptional()
  categoryConfigs?: Array<Record<string, any>>;

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  permanentBanConditions?: Record<string, any>;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowAppealResubmission?: boolean;
}

export class ConfirmViolationDto {
  @ApiProperty()
  @IsUUID()
  userId: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  reportCaseId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  reportId?: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  postId?: string;

  @ApiProperty({ example: 'HARASSMENT' })
  @IsString()
  @IsNotEmpty()
  category: string;

  @ApiProperty({ enum: ViolationSeverity, example: ViolationSeverity.MEDIUM })
  @IsEnum(ViolationSeverity)
  severity: ViolationSeverity;

  @ApiPropertyOptional({ example: 'Harassment and abusive conduct' })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiProperty({ example: 'Content violates community guidelines regarding harassment.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  reason: string;

  @ApiPropertyOptional({ description: 'Internal reviewer-only moderation notes' })
  @IsString()
  @IsOptional()
  internalNotes?: string;

  @ApiPropertyOptional({ example: 'HARASS-2' })
  @IsString()
  @IsOptional()
  policyRef?: string;

  @ApiPropertyOptional({ enum: EnforcementActionOverride, default: EnforcementActionOverride.AUTO })
  @IsEnum(EnforcementActionOverride)
  @IsOptional()
  actionOverride?: EnforcementActionOverride;

  @ApiPropertyOptional({ enum: RestrictionType, isArray: true })
  @IsArray()
  @IsEnum(RestrictionType, { each: true })
  @IsOptional()
  restrictionTypes?: RestrictionType[];

  @ApiPropertyOptional({ example: 7 })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  durationDays?: number;
}

export class ReverseViolationDto {
  @ApiProperty({ example: 'Reversed following supervisory review.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  reason: string;
}

export class SubmitAppealDto {
  @ApiProperty({ enum: AppealTargetType })
  @IsEnum(AppealTargetType)
  targetType: AppealTargetType;

  @ApiProperty()
  @IsUUID()
  targetId: string;

  @ApiProperty({ example: 'This post was satirical news commentary and did not violate policy.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  reason: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  details?: string;
}

export class ReviewAppealDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsEnum(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  @ApiProperty({ example: 'After secondary review, no community guidelines violation occurred.' })
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  decisionReason: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  internalNotes?: string;

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  resubmissionAllowed?: boolean;

  @ApiPropertyOptional({
    enum: ['NONE', 'REMOVE_POST', 'FEATURE_RESTRICTION', 'SUSPENSION', 'PERMANENT_BAN'],
    default: 'NONE',
  })
  @IsEnum(['NONE', 'REMOVE_POST', 'FEATURE_RESTRICTION', 'SUSPENSION', 'PERMANENT_BAN'])
  @IsOptional()
  accountAction?: 'NONE' | 'REMOVE_POST' | 'FEATURE_RESTRICTION' | 'SUSPENSION' | 'PERMANENT_BAN';

  @ApiPropertyOptional({ default: false })
  @IsBoolean()
  @IsOptional()
  removePost?: boolean;

  @ApiPropertyOptional({ enum: RestrictionType, isArray: true })
  @IsArray()
  @IsEnum(RestrictionType, { each: true })
  @IsOptional()
  restrictionTypes?: RestrictionType[];

  @ApiPropertyOptional({ example: 7 })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  durationDays?: number;
}
