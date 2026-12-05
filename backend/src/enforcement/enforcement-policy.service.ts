import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { RestrictionType, ViolationSeverity } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../permissions/permissions.guard';
import { UpdateEnforcementPolicyDto } from './dto/enforcement.dto';

export interface CategoryConfig {
  code: string;
  label: string;
  description: string;
  defaultSeverity: ViolationSeverity;
  enabled: boolean;
}

export const DEFAULT_CATEGORY_CONFIGS: CategoryConfig[] = [
  {
    code: 'SPAM',
    label: 'Spam & Scam',
    description: 'Repetitive, deceptive, or fraudulent activity',
    defaultSeverity: ViolationSeverity.LOW,
    enabled: true,
  },
  {
    code: 'HARASSMENT',
    label: 'Harassment & Bullying',
    description: 'Targeted abuse, intimidation, or bullying',
    defaultSeverity: ViolationSeverity.MEDIUM,
    enabled: true,
  },
  {
    code: 'MISINFORMATION',
    label: 'Misinformation',
    description: 'False or misleading news and manipulated claims',
    defaultSeverity: ViolationSeverity.MEDIUM,
    enabled: true,
  },
  {
    code: 'INAPPROPRIATE_CONTENT',
    label: 'Inappropriate Content',
    description: 'Nudity, graphic, or adult-oriented violations',
    defaultSeverity: ViolationSeverity.HIGH,
    enabled: true,
  },
  {
    code: 'HATE_SPEECH',
    label: 'Hate Speech',
    description: 'Attacks or dehumanization targeting protected groups',
    defaultSeverity: ViolationSeverity.HIGH,
    enabled: true,
  },
  {
    code: 'VIOLENCE',
    label: 'Violence & Threats',
    description: 'Violent threats, incitement, or dangerous content',
    defaultSeverity: ViolationSeverity.CRITICAL,
    enabled: true,
  },
  {
    code: 'OTHER',
    label: 'Other Policy Violation',
    description: 'Other Community Guidelines violations',
    defaultSeverity: ViolationSeverity.LOW,
    enabled: true,
  },
];

export const DEFAULT_WARNING_LEVELS = {
  '1': { label: 'Formal Notice', description: 'First eligible violation reminder' },
  '2': { label: 'Final Warning', description: 'Final notice prior to feature restrictions' },
};

export const DEFAULT_SEVERITY_RULES = {
  LOW: { strikeWeight: 1, firstViolationWarningOnly: true, skipWarning: false, immediateAction: null },
  MEDIUM: { strikeWeight: 1, firstViolationWarningOnly: true, skipWarning: false, immediateAction: null },
  HIGH: { strikeWeight: 2, firstViolationWarningOnly: false, skipWarning: true, immediateAction: 'FEATURE_RESTRICTION' },
  CRITICAL: { strikeWeight: 5, firstViolationWarningOnly: false, skipWarning: true, immediateAction: 'PERMANENT_BAN' },
};

export const DEFAULT_PERMANENT_BAN_CONDITIONS = {
  criticalSeverityAutoBan: true,
  maxActiveStrikes: 5,
  severeRepeatCategories: ['VIOLENCE', 'HATE_SPEECH'],
};

export const DEFAULT_RESTRICTION_TYPES: RestrictionType[] = [
  RestrictionType.POST_RESTRICTION,
  RestrictionType.COMMENT_RESTRICTION,
];

@Injectable()
export class EnforcementPolicyService implements OnModuleInit {
  private readonly logger = new Logger(EnforcementPolicyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    try {
      await this.getActivePolicy();
    } catch (err: any) {
      this.logger.warn(`Deferred default enforcement policy initialization: ${err?.message}`);
    }
  }

  async getActivePolicy() {
    let policy = await this.prisma.enforcementPolicy.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (!policy) {
      policy = await this.prisma.enforcementPolicy.upsert({
        where: { name: 'default' },
        update: { isActive: true },
        create: {
          name: 'default',
          isActive: true,
          strikeExpirationDays: 90,
          warningThreshold: 1,
          featureRestrictionThreshold: 2,
          suspensionThreshold: 3,
          permanentBanThreshold: 5,
          defaultRestrictionDays: 3,
          defaultSuspensionDays: 7,
          defaultRestrictionTypes: DEFAULT_RESTRICTION_TYPES,
          warningLevels: DEFAULT_WARNING_LEVELS,
          severityRules: DEFAULT_SEVERITY_RULES,
          categoryConfigs: DEFAULT_CATEGORY_CONFIGS as any,
          permanentBanConditions: DEFAULT_PERMANENT_BAN_CONDITIONS,
          allowAppealResubmission: false,
        },
      });
    }

    return policy;
  }

  async getCategories(): Promise<CategoryConfig[]> {
    const policy = await this.getActivePolicy();
    const raw = policy.categoryConfigs as unknown as CategoryConfig[];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.filter((c) => c && c.enabled !== false);
    }
    return DEFAULT_CATEGORY_CONFIGS;
  }

  async updatePolicy(actor: AuthUser, dto: UpdateEnforcementPolicyDto) {
    const current = await this.getActivePolicy();

    const nextFeatureThreshold =
      dto.featureRestrictionThreshold ?? current.featureRestrictionThreshold;
    const nextSuspensionThreshold =
      dto.suspensionThreshold ?? current.suspensionThreshold;
    const nextBanThreshold =
      dto.permanentBanThreshold ?? current.permanentBanThreshold;

    if (
      nextFeatureThreshold > nextSuspensionThreshold ||
      nextSuspensionThreshold > nextBanThreshold
    ) {
      throw new BadRequestException(
        'Thresholds must satisfy featureRestrictionThreshold <= suspensionThreshold <= permanentBanThreshold',
      );
    }

    const updated = await this.prisma.enforcementPolicy.update({
      where: { id: current.id },
      data: {
        ...(dto.strikeExpirationDays !== undefined
          ? { strikeExpirationDays: dto.strikeExpirationDays }
          : {}),
        ...(dto.warningThreshold !== undefined
          ? { warningThreshold: dto.warningThreshold }
          : {}),
        ...(dto.featureRestrictionThreshold !== undefined
          ? { featureRestrictionThreshold: dto.featureRestrictionThreshold }
          : {}),
        ...(dto.suspensionThreshold !== undefined
          ? { suspensionThreshold: dto.suspensionThreshold }
          : {}),
        ...(dto.permanentBanThreshold !== undefined
          ? { permanentBanThreshold: dto.permanentBanThreshold }
          : {}),
        ...(dto.defaultRestrictionDays !== undefined
          ? { defaultRestrictionDays: dto.defaultRestrictionDays }
          : {}),
        ...(dto.defaultSuspensionDays !== undefined
          ? { defaultSuspensionDays: dto.defaultSuspensionDays }
          : {}),
        ...(dto.defaultRestrictionTypes !== undefined
          ? { defaultRestrictionTypes: dto.defaultRestrictionTypes as any }
          : {}),
        ...(dto.warningLevels !== undefined
          ? { warningLevels: dto.warningLevels as any }
          : {}),
        ...(dto.severityRules !== undefined
          ? { severityRules: dto.severityRules as any }
          : {}),
        ...(dto.categoryConfigs !== undefined
          ? { categoryConfigs: dto.categoryConfigs as any }
          : {}),
        ...(dto.permanentBanConditions !== undefined
          ? { permanentBanConditions: dto.permanentBanConditions as any }
          : {}),
        ...(dto.allowAppealResubmission !== undefined
          ? { allowAppealResubmission: dto.allowAppealResubmission }
          : {}),
        updatedById: actor.id,
      },
    });

    await this.audit.log({
      category: 'ADMIN_ACTION',
      action: 'ENFORCEMENT_POLICY_UPDATED',
      userId: actor.id,
      resource: `enforcement-policy:${updated.id}`,
      payload: { ...dto },
    });

    return updated;
  }
}
