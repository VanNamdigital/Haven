import { Injectable } from '@nestjs/common';
import type {
  RuleContext,
  RuleResult,
  RuleViolation,
  ValidationRuleDefLike,
} from './rule-types';

/**
 * Pure rule evaluation engine. Drive Core and upload paths call this with
 * rules resolved from the bound Preset — never with hard-coded standards.
 */
@Injectable()
export class RuleValidatorEngine {
  async validate(
    context: RuleContext,
    rules: ValidationRuleDefLike[],
  ): Promise<RuleResult> {
    const violations: RuleViolation[] = [];
    for (const rule of rules ?? []) {
      const result = this.evaluateRule(rule, context);
      if (result) violations.push(result);
    }
    return {
      ok: violations.every((v) => v.severity !== 'BLOCK'),
      violations,
    };
  }

  evaluateRule(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    switch (rule.kind) {
      case 'naming':
        return this.evalNaming(rule, ctx);
      case 'extension':
        return this.evalExtension(rule, ctx);
      case 'mime':
        return this.evalMime(rule, ctx);
      case 'metadata':
        return this.evalMetadata(rule, ctx);
      case 'size':
        return this.evalSize(rule, ctx);
      default:
        return null;
    }
  }

  private evalNaming(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    if (!rule.pattern || !ctx.fileName) return null;
    let re: RegExp;
    try {
      re = new RegExp(rule.pattern);
    } catch {
      return {
        ruleKey: rule.key,
        field: 'name',
        severity: 'WARNING',
        code: 'INVALID_RULE_PATTERN',
        message: `Rule '${rule.key}' has an invalid regex pattern.`,
      };
    }
    if (re.test(ctx.fileName)) {
      if (['transition', 'update_metadata'].includes(ctx.action) && typeof rule.config?.metadataPattern === 'string' && Array.isArray(rule.config.metadataFields)) {
        let captures: RegExpMatchArray | null;
        try { captures = ctx.fileName.match(new RegExp(rule.config.metadataPattern)); } catch { captures = null; }
        const fields = rule.config.metadataFields as string[];
        const mismatch = fields.find((key, index) => !captures || String(ctx.metadata?.[key] ?? '') !== captures[index + 1]);
        if (mismatch) return { ruleKey: rule.key, field: mismatch, severity: rule.severity,
          code: 'NAMING_METADATA_MISMATCH', message: `Metadata '${mismatch}' must match the corresponding field in the file name.` };
      }
      return null;
    }
    return {
      ruleKey: rule.key,
      field: 'name',
      severity: rule.severity,
      code: 'NAMING_VIOLATION',
      message:
        rule.message ??
        `Tên file '${ctx.fileName}' không khớp quy tắc đặt tên.`,
    };
  }

  private evalExtension(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    const allowed = (rule.extensions ?? []).map((e) => e.toLowerCase().replace(/^\./, ''));
    if (allowed.length === 0) return null;
    const ext = (ctx.extension ?? '').toLowerCase().replace(/^\./, '');
    if (!ext || allowed.includes(ext)) return null;
    return {
      ruleKey: rule.key,
      field: 'extension',
      severity: rule.severity,
      code: 'EXTENSION_VIOLATION',
      message:
        rule.message ??
        `Đuôi file '.${ext}' không nằm trong danh sách cho phép.`,
    };
  }

  private evalMime(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    const allowed = (rule.mimes ?? []).map((m) => m.toLowerCase());
    if (allowed.length === 0 || !ctx.mimeType) return null;
    const mime = ctx.mimeType.toLowerCase();
    if (allowed.includes(mime)) return null;
    return {
      ruleKey: rule.key,
      field: 'mimeType',
      severity: rule.severity,
      code: 'MIME_VIOLATION',
      message: rule.message ?? `MIME type '${ctx.mimeType}' is not allowed.`,
    };
  }

  private evalMetadata(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    const key = rule.metadataKey;
    if (!key) return null;
    const value = ctx.metadata?.[key];
    const missing =
      value === undefined ||
      value === null ||
      value === '' ||
      (Array.isArray(value) && value.length === 0);
    if (!missing) return null;
    return {
      ruleKey: rule.key,
      field: key,
      severity: rule.severity,
      code: 'METADATA_REQUIRED',
      message:
        rule.message ?? `Trường metadata '${key}' là bắt buộc.`,
    };
  }

  private evalSize(
    rule: ValidationRuleDefLike,
    ctx: RuleContext,
  ): RuleViolation | null {
    if (typeof ctx.sizeBytes !== 'number') return null;
    const min =
      typeof rule.config?.min === 'number' ? (rule.config.min as number) : undefined;
    const max =
      typeof rule.config?.max === 'number' ? (rule.config.max as number) : undefined;
    if (min !== undefined && ctx.sizeBytes < min) {
      return {
        ruleKey: rule.key,
        field: 'sizeBytes',
        severity: rule.severity,
        code: 'SIZE_TOO_SMALL',
        message: rule.message ?? `File size must be at least ${min} bytes.`,
      };
    }
    if (max !== undefined && ctx.sizeBytes > max) {
      return {
        ruleKey: rule.key,
        field: 'sizeBytes',
        severity: rule.severity,
        code: 'SIZE_TOO_LARGE',
        message: rule.message ?? `File size must not exceed ${max} bytes.`,
      };
    }
    return null;
  }
}
