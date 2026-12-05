import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuthorResponseDto {
  @ApiProperty({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  id: string;

  @ApiProperty({ example: 'ada_l' })
  username: string;

  @ApiPropertyOptional({ example: 'Ada Lovelace', nullable: true })
  fullName: string | null;

  @ApiPropertyOptional({
    example: 'https://res.cloudinary.com/demo/image/upload/v1/news_share/avatars/uid.jpg',
    nullable: true,
  })
  avatarUrl: string | null;
}

export class ProfileResponseDto {
  @ApiProperty({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  id: string;

  @ApiProperty({ example: 'ada_l' })
  username: string;

  @ApiPropertyOptional({ example: 'Ada Lovelace', nullable: true })
  fullName: string | null;

  @ApiPropertyOptional({ example: 'Mathematician', nullable: true })
  bio: string | null;

  @ApiPropertyOptional({
    example: 'https://res.cloudinary.com/demo/image/upload/v1/news_share/avatars/uid.jpg',
    nullable: true,
  })
  avatarUrl: string | null;

  @ApiProperty({ example: 12 })
  followersCount: number;

  @ApiProperty({ example: 7 })
  followingCount: number;

  @ApiPropertyOptional({ example: 3 })
  postsCount?: number;

  @ApiPropertyOptional({ example: false })
  isFollowing?: boolean;

  @ApiPropertyOptional({ example: false })
  isPrivate?: boolean;
}

export class UserWarningSummaryDto {
  @ApiProperty({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  id: string;

  @ApiProperty({ example: 'Please review community guidelines.' })
  message: string;

  @ApiPropertyOptional({ example: 'COMMUNITY-STANDARDS-V1', nullable: true })
  policyRef: string | null;

  @ApiPropertyOptional({ nullable: true })
  violationId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  caseId?: string | null;

  @ApiProperty({ example: '2026-12-05T10:00:00.000Z' })
  createdAt: string;
}

export class MeResponseDto extends ProfileResponseDto {
  @ApiProperty({ example: 'ada@example.com' })
  email: string;

  @ApiProperty({ example: 'USER', enum: ['USER', 'ADMIN', 'AUDITOR'] })
  role: string;

  @ApiPropertyOptional({ example: 0 })
  warningCount?: number;

  @ApiPropertyOptional({ example: 0 })
  activeStrikesCount?: number;

  @ApiPropertyOptional({ example: 'GOOD' })
  standing?: string;

  @ApiPropertyOptional({ type: UserWarningSummaryDto, nullable: true })
  latestWarning?: UserWarningSummaryDto | null;
}

export function toAuthor(profile: {
  id: string;
  username: string;
  fullName: string | null;
  avatarUrl: string | null;
}): AuthorResponseDto {
  return {
    id: profile.id,
    username: profile.username,
    fullName: profile.fullName ?? null,
    avatarUrl: profile.avatarUrl ?? null,
  };
}

export function toProfile(profile: {
  id: string;
  username: string;
  fullName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  followersCount: number;
  followingCount: number;
  postsCount?: number;
  isFollowing?: boolean;
}): ProfileResponseDto {
  return {
    id: profile.id,
    username: profile.username,
    fullName: profile.fullName ?? null,
    bio: profile.bio ?? null,
    avatarUrl: profile.avatarUrl ?? null,
    followersCount: profile.followersCount,
    followingCount: profile.followingCount,
    postsCount: profile.postsCount,
    isFollowing: profile.isFollowing,
  };
}

export function toMe(
  user: { id: string; email: string; role?: string },
  profile: {
    username: string;
    fullName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    followersCount: number;
    followingCount: number;
    postsCount?: number;
    warningCount?: number;
    activeStrikesCount?: number;
    standing?: string;
    latestWarning?: UserWarningSummaryDto | null;
  },
): MeResponseDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role || 'USER',
    username: profile.username,
    fullName: profile.fullName ?? null,
    bio: profile.bio ?? null,
    avatarUrl: profile.avatarUrl ?? null,
    followersCount: profile.followersCount,
    followingCount: profile.followingCount,
    postsCount: profile.postsCount,
    ...(profile.warningCount !== undefined ? { warningCount: profile.warningCount } : {}),
    ...(profile.activeStrikesCount !== undefined
      ? { activeStrikesCount: profile.activeStrikesCount }
      : {}),
    ...(profile.standing !== undefined ? { standing: profile.standing } : {}),
    ...(profile.latestWarning !== undefined ? { latestWarning: profile.latestWarning } : {}),
  };
}
