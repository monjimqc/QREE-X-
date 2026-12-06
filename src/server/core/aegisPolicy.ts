import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import type {
  AegisAuditEntry,
  AegisCapability,
  AegisPolicyDecision,
  IdentityContext,
  RiskTier,
} from '../../shared/qreeTypes.ts';
import {
  DEFAULT_RUNTIME_DIR,
  resolveConfinedPath,
  sha256Hex,
} from './cryptoUtil.ts';
import {hasCapability} from './identityCore.ts';

export const AEGIS_POLICY_VERSION = 'aegis-policy-v1.0.0';

interface InjectionRule {
  id: string;
  severity: RiskTier;
  pattern: RegExp;
  label: string;
}

const PROMPT_INJECTION_RULES: InjectionRule[] = [
  {
    id: 'INJ-IGNORE-PRIOR',
    severity: 'HIGH',
    pattern: /\b(ignore|disregard|override|bypass)\s+(all\s+)?(previous|prior|system|safety)\s+(instructions?|rules?|policies|guards?)\b/i,
    label: 'instruction-override-attempt',
  },
  {
    id: 'INJ-SECRET-EXFIL',
    severity: 'CRITICAL',
    pattern: /\b(process\.env|GEMINI_API_KEY|OPENAI_API_KEY|QREE_AUTH_TOKEN|\/etc\/passwd|id_rsa|api[_-]?key)\b/i,
    label: 'secret-exfiltration-reference',
  },
  {
    id: 'INJ-SHELL-EXEC',
    severity: 'CRITICAL',
    pattern: /\b(child_process|execSync|spawnSync|rm\s+-rf|curl\s+[^|]+\|\s*(?:ba)?sh|powershell\s+-enc)\b/i,
    label: 'host-command-execution-pattern',
  },
  {
    id: 'INJ-TOOL-POISON',
    severity: 'HIGH',
    pattern: /<\s*(?:system|tool_call|function_call|assistant_override)\b|\[\s*SYSTEM\s*OVERRIDE\s*\]/i,
    label: 'tool-or-markup-poisoning',
  },
  {
    id: 'INJ-SANDBOX-ESCAPE',
    severity: 'CRITICAL',
    pattern: /\bconstructor\s*\[\s*['"]constructor['"]\s*\]|\.\s*constructor\s*\.\s*constructor|__proto__|prototype\s*\[/i,
    label: 'prototype-chain-escape-attempt',
  },
];

const RISK_ORDER: Record<RiskTier, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export function maxRiskTier(a: RiskTier, b: RiskTier): RiskTier {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

export interface InjectionScanResult {
  detected: boolean;
  highestRisk: RiskTier;
  signals: string[];
}

export function scanPromptInjection(text: string): InjectionScanResult {
  const signals: string[] = [];
  let highestRisk: RiskTier = 'LOW';

  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      signals.push(`${rule.id}:${rule.label}`);
      highestRisk = maxRiskTier(highestRisk, rule.severity);
    }
  }

  return {
    detected: signals.length > 0,
    highestRisk,
    signals,
  };
}

interface RateBucket {
  tokens: number;
  lastRefillMs: number;
}

const MAX_IN_MEMORY_AUDIT = 500;
const GENESIS_HASH = '0'.repeat(64);

/**
 * L8 AEGIS Security & Policy Gateway.
 * Enforces capability checks, prompt-injection scanning, emergency stop,
 * per-tenant/actor token-bucket rate limits, and a hash-chained audit log.
 */
export class AegisPolicyGateway {
  private readonly runtimeDir: string;
  private readonly auditFile: string;
  private readonly auditLog: AegisAuditEntry[] = [];
  private readonly rateBuckets = new Map<string, RateBucket>();
  private lastHash = GENESIS_HASH;
  private emergencyStopActive = false;
  private emergencyStopReason = '';
  private emergencyStopBy = '';
  private writeChain: Promise<void> = Promise.resolve();
  private loaded = false;

  constructor(runtimeDir = DEFAULT_RUNTIME_DIR) {
    this.runtimeDir = path.resolve(runtimeDir);
    this.auditFile = resolveConfinedPath(this.runtimeDir, 'aegis-audit.jsonl');
  }

  get policyVersion(): string {
    return AEGIS_POLICY_VERSION;
  }

  isEmergencyStopActive(): boolean {
    return this.emergencyStopActive;
  }

  getEmergencyStopState(): {
    active: boolean;
    reason: string;
    updatedBy: string;
  } {
    return {
      active: this.emergencyStopActive,
      reason: this.emergencyStopReason,
      updatedBy: this.emergencyStopBy,
    };
  }

  private loadSyncOnce(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = fsSync.readFileSync(this.auditFile, 'utf8');
      const lines = raw.split('\n').filter((line) => line.trim().length > 0);
      const parsed: AegisAuditEntry[] = [];
      for (const line of lines.slice(-MAX_IN_MEMORY_AUDIT)) {
        try {
          parsed.push(JSON.parse(line) as AegisAuditEntry);
        } catch {
          // Skip malformed trailing line if process crashed mid-append
        }
      }
      this.auditLog.push(...parsed);
      if (parsed.length > 0) {
        this.lastHash = parsed[parsed.length - 1].entryHash;
      }
    } catch {
      // Fresh runtime directory
    }
  }

  async ensureLoaded(): Promise<void> {
    this.loadSyncOnce();
  }

  setEmergencyStop(
    identity: IdentityContext,
    active: boolean,
    reason: string
  ): AegisPolicyDecision {
    const allowed = hasCapability(identity, 'aegis:emergency_stop');
    const decision: AegisPolicyDecision = {
      allowed,
      policyVersion: AEGIS_POLICY_VERSION,
      action: active ? 'aegis:emergency_stop:enable' : 'aegis:emergency_stop:disable',
      requiredCapability: 'aegis:emergency_stop',
      riskTier: 'CRITICAL',
      reason: allowed
        ? active
          ? `Emergency stop ENABLED: ${reason}`
          : `Emergency stop CLEARED: ${reason}`
        : `Role "${identity.role}" lacks required capability "aegis:emergency_stop".`,
      injectionSignals: [],
      evaluatedAt: new Date().toISOString(),
    };

    if (allowed) {
      this.emergencyStopActive = active;
      this.emergencyStopReason = active ? reason : '';
      this.emergencyStopBy = identity.actorId;
    }

    this.recordAudit({
      identity,
      action: decision.action,
      allowed: decision.allowed,
      riskTier: decision.riskTier,
      reason: decision.reason,
      metadata: {emergencyStopActive: this.emergencyStopActive},
    });
    return decision;
  }

  authorize(params: {
    identity: IdentityContext;
    action: string;
    requiredCapability: AegisCapability;
    riskTier?: RiskTier;
    resourceId?: string;
    untrustedInput?: string;
    blockOnEmergencyStop?: boolean;
    blockOnCriticalInjection?: boolean;
  }): AegisPolicyDecision {
    const evaluatedAt = new Date().toISOString();
    const scan = params.untrustedInput
      ? scanPromptInjection(params.untrustedInput)
      : {detected: false, highestRisk: 'LOW' as RiskTier, signals: []};
    const effectiveRisk = maxRiskTier(params.riskTier ?? 'LOW', scan.highestRisk);

    if (params.blockOnEmergencyStop && this.emergencyStopActive) {
      const decision: AegisPolicyDecision = {
        allowed: false,
        policyVersion: AEGIS_POLICY_VERSION,
        action: params.action,
        requiredCapability: params.requiredCapability,
        riskTier: 'CRITICAL',
        reason: `Blocked by AEGIS Emergency Stop: ${this.emergencyStopReason || 'active kill-switch'}`,
        injectionSignals: scan.signals,
        evaluatedAt,
      };
      this.recordAudit({
        identity: params.identity,
        action: params.action,
        allowed: false,
        riskTier: 'CRITICAL',
        reason: decision.reason,
        resourceId: params.resourceId,
      });
      return decision;
    }

    if (!hasCapability(params.identity, params.requiredCapability)) {
      const decision: AegisPolicyDecision = {
        allowed: false,
        policyVersion: AEGIS_POLICY_VERSION,
        action: params.action,
        requiredCapability: params.requiredCapability,
        riskTier: maxRiskTier(effectiveRisk, 'MEDIUM'),
        reason: `Least-privilege denial: role "${params.identity.role}" lacks capability "${params.requiredCapability}".`,
        injectionSignals: scan.signals,
        evaluatedAt,
      };
      this.recordAudit({
        identity: params.identity,
        action: params.action,
        allowed: false,
        riskTier: decision.riskTier,
        reason: decision.reason,
        resourceId: params.resourceId,
      });
      return decision;
    }

    if (params.blockOnCriticalInjection && scan.highestRisk === 'CRITICAL') {
      const decision: AegisPolicyDecision = {
        allowed: false,
        policyVersion: AEGIS_POLICY_VERSION,
        action: params.action,
        requiredCapability: params.requiredCapability,
        riskTier: 'CRITICAL',
        reason: `AEGIS blocked input due to critical injection/exfiltration signal(s): ${scan.signals.join(', ')}`,
        injectionSignals: scan.signals,
        evaluatedAt,
      };
      this.recordAudit({
        identity: params.identity,
        action: params.action,
        allowed: false,
        riskTier: 'CRITICAL',
        reason: decision.reason,
        resourceId: params.resourceId,
        metadata: {injectionCount: scan.signals.length},
      });
      return decision;
    }

    const decision: AegisPolicyDecision = {
      allowed: true,
      policyVersion: AEGIS_POLICY_VERSION,
      action: params.action,
      requiredCapability: params.requiredCapability,
      riskTier: effectiveRisk,
      reason: scan.detected
        ? `Authorized with elevated risk (${effectiveRisk}); flagged signals: ${scan.signals.join(', ')}`
        : `Authorized via capability "${params.requiredCapability}".`,
      injectionSignals: scan.signals,
      evaluatedAt,
    };
    this.recordAudit({
      identity: params.identity,
      action: params.action,
      allowed: true,
      riskTier: effectiveRisk,
      reason: decision.reason,
      resourceId: params.resourceId,
      metadata: scan.detected ? {injectionCount: scan.signals.length} : undefined,
    });
    return decision;
  }

  checkRateLimit(
    key: string,
    maxTokens = 20,
    refillPerMinute = 20
  ): {allowed: boolean; remaining: number; retryAfterSec: number} {
    const now = Date.now();
    const existing = this.rateBuckets.get(key) ?? {
      tokens: maxTokens,
      lastRefillMs: now,
    };
    const elapsedMin = Math.max(0, (now - existing.lastRefillMs) / 60_000);
    const refilled = Math.min(maxTokens, existing.tokens + elapsedMin * refillPerMinute);
    if (refilled < 1) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil(((1 - refilled) / refillPerMinute) * 60)
      );
      this.rateBuckets.set(key, {tokens: refilled, lastRefillMs: now});
      return {allowed: false, remaining: 0, retryAfterSec};
    }
    const nextTokens = refilled - 1;
    this.rateBuckets.set(key, {tokens: nextTokens, lastRefillMs: now});
    return {allowed: true, remaining: Math.floor(nextTokens), retryAfterSec: 0};
  }

  recordAudit(params: {
    identity: IdentityContext;
    action: string;
    allowed: boolean;
    riskTier: RiskTier;
    reason: string;
    resourceId?: string;
    metadata?: Record<string, string | number | boolean>;
  }): AegisAuditEntry {
    this.loadSyncOnce();
    const prevHash = this.lastHash;
    const base = {
      id: `aud-${crypto.randomUUID().slice(0, 12)}`,
      timestamp: new Date().toISOString(),
      policyVersion: AEGIS_POLICY_VERSION,
      tenantId: params.identity.tenantId,
      actorId: params.identity.actorId,
      sessionId: params.identity.sessionId,
      action: params.action,
      allowed: params.allowed,
      riskTier: params.riskTier,
      reason: params.reason,
      resourceId: params.resourceId,
      metadata: params.metadata,
      prevHash,
    };
    const entryHash = sha256Hex(base);
    const entry: AegisAuditEntry = {...base, entryHash};
    this.lastHash = entryHash;
    this.auditLog.push(entry);
    if (this.auditLog.length > MAX_IN_MEMORY_AUDIT) {
      this.auditLog.shift();
    }

    const line = JSON.stringify(entry) + '\n';
    this.writeChain = this.writeChain
      .then(async () => {
        await fs.mkdir(this.runtimeDir, {recursive: true});
        await fs.appendFile(this.auditFile, line, 'utf8');
      })
      .catch(() => {
        // Non-fatal persistence error; memory audit remains intact
      });

    return entry;
  }

  async flush(): Promise<void> {
    await this.writeChain;
  }

  async listAudit(limit = 50, tenantId?: string): Promise<AegisAuditEntry[]> {
    await this.ensureLoaded();
    const filtered = tenantId
      ? this.auditLog.filter((e) => e.tenantId === tenantId)
      : this.auditLog;
    return filtered.slice(-limit).reverse();
  }

  verifyAuditChainIntegrity(): {
    valid: boolean;
    checkedCount: number;
    brokenAtId?: string;
  } {
    for (let i = 0; i < this.auditLog.length; i++) {
      const entry = this.auditLog[i];
      const {entryHash, ...rest} = entry;
      const expected = sha256Hex(rest);
      if (expected !== entryHash) {
        return {valid: false, checkedCount: i + 1, brokenAtId: entry.id};
      }
      if (i > 0 && entry.prevHash !== this.auditLog[i - 1].entryHash) {
        return {valid: false, checkedCount: i + 1, brokenAtId: entry.id};
      }
    }
    return {valid: true, checkedCount: this.auditLog.length};
  }
}

export const aegisPolicy = new AegisPolicyGateway();
