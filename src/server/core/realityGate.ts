import type {
  GroundingSource,
  RealityGateCheck,
  RealityGateReport,
  RealityGateStatus,
  SandboxExecutionResult,
  VerificationReport,
} from '../../shared/qreeTypes.ts';
import {sha256Hex} from './cryptoUtil.ts';

export interface ClaimEvidenceInput {
  claim: string;
  claimType: 'code_change' | 'computation' | 'factual_research' | 'operational';
  evidence: {
    fileChanged?: boolean;
    diffRecorded?: boolean;
    testsExecuted?: boolean;
    testsPassed?: boolean;
    independentVerification?: boolean;
    artifactSha256?: string;
    groundingUrls?: string[];
    sandboxExitOk?: boolean;
    contradictionsCount?: number;
    simulatedOnly?: boolean;
  };
}

function finalizeReport(
  checks: RealityGateCheck[],
  options: {
    hasHardFailure: boolean;
    simulatedOnly?: boolean;
    positiveCheckIds?: Set<string>;
    extraBlockers?: string[];
  }
): RealityGateReport {
  const requiredChecks = checks.filter((c) => c.required);
  const requiredPassed = requiredChecks.filter((c) => c.passed).length;
  const requiredTotal = requiredChecks.length;
  const positiveChecks = options.positiveCheckIds
    ? requiredChecks.filter((c) => options.positiveCheckIds!.has(c.id))
    : requiredChecks;
  const positivePassed = positiveChecks.filter((c) => c.passed).length;
  const score =
    positiveChecks.length > 0
      ? Math.round((positivePassed / positiveChecks.length) * 100)
      : requiredTotal > 0
        ? Math.round((requiredPassed / requiredTotal) * 100)
        : 0;

  const blockingReasons = [
    ...(options.extraBlockers ?? []),
    ...requiredChecks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.detail}`),
  ];

  let status: RealityGateStatus;
  if (options.simulatedOnly) {
    status = 'NOT_PROVEN';
  } else if (options.hasHardFailure) {
    status = 'FAILED_VERIFICATION';
  } else if (requiredTotal > 0 && requiredPassed === requiredTotal) {
    status = 'PROVEN';
  } else if (positivePassed > 0) {
    status = 'PARTIALLY_PROVEN';
  } else {
    status = 'NOT_PROVEN';
  }

  const summary =
    status === 'PROVEN'
      ? `PROVEN: All ${requiredTotal}/${requiredTotal} required evidence checks passed (${score}%).`
      : status === 'FAILED_VERIFICATION'
        ? `FAILED_VERIFICATION: Verification failure or unresolved contradiction blocked release (${positivePassed}/${positiveChecks.length} proof checks passed).`
        : status === 'PARTIALLY_PROVEN'
          ? `PARTIALLY_PROVEN: Only ${positivePassed}/${positiveChecks.length} concrete proof checks have backing evidence.`
          : `NOT_PROVEN: Insufficient real execution evidence (${positivePassed}/${positiveChecks.length} concrete proof checks passed).`;

  const evaluatedAt = new Date().toISOString();
  const base = {
    status,
    evaluatedAt,
    score,
    requiredPassed: positivePassed,
    requiredTotal: positiveChecks.length,
    summary,
    blockingReasons,
    checks,
  };
  return {
    ...base,
    reportSha256: sha256Hex(base),
  };
}

/**
 * QREE Reality Gate — Standalone claim verification.
 * Prevents simulated or unverified agent claims (e.g. "I fixed the file") from
 * ever being promoted to PROVEN without concrete recorded proofs & SHA-256.
 */
export function evaluateClaimRealityGate(
  input: ClaimEvidenceInput
): RealityGateReport {
  const ev = input.evidence;
  const checks: RealityGateCheck[] = [];
  const extraBlockers: string[] = [];
  let hasHardFailure = false;

  if (ev.simulatedOnly) {
    checks.push({
      id: 'no-simulation',
      label: 'Real execution (not simulated)',
      required: true,
      passed: false,
      detail: 'Output is explicitly flagged as simulated; Reality Gate forbids PROVEN status.',
    });
    extraBlockers.push('Simulated output cannot be promoted to an operational claim.');
  } else {
    checks.push({
      id: 'no-simulation',
      label: 'Real execution (not simulated)',
      required: true,
      passed: true,
      detail: 'Not marked as simulation-only.',
    });
  }

  if (input.claimType === 'code_change') {
    checks.push(
      {
        id: 'file-changed',
        label: 'Target file actually changed',
        required: true,
        passed: ev.fileChanged === true,
        detail: ev.fileChanged ? 'Filesystem mutation confirmed.' : 'Missing file modification proof.',
      },
      {
        id: 'diff-recorded',
        label: 'Diff recorded',
        required: true,
        passed: ev.diffRecorded === true,
        detail: ev.diffRecorded ? 'Diff captured in evidence log.' : 'No recorded diff provided.',
      },
      {
        id: 'tests-executed',
        label: 'Real test executed',
        required: true,
        passed: ev.testsExecuted === true,
        detail: ev.testsExecuted ? 'Test command ran.' : 'No test execution recorded.',
      },
      {
        id: 'tests-passed',
        label: 'Test result passed',
        required: true,
        passed: ev.testsExecuted === true && ev.testsPassed === true,
        detail:
          ev.testsExecuted === true && ev.testsPassed === false
            ? 'Executed tests FAILED.'
            : ev.testsPassed
              ? 'All required tests passed.'
              : 'No passing test result recorded.',
      }
    );
    if (ev.testsExecuted === true && ev.testsPassed === false) {
      hasHardFailure = true;
    }
  } else if (input.claimType === 'computation') {
    checks.push({
      id: 'sandbox-exit',
      label: 'Isolated sandbox execution passed',
      required: true,
      passed: ev.sandboxExitOk === true,
      detail:
        ev.sandboxExitOk === false
          ? 'Sandbox execution returned non-zero / error.'
          : ev.sandboxExitOk
            ? 'Deterministic sandbox run succeeded.'
            : 'No sandbox execution proof supplied.',
    });
    if (ev.sandboxExitOk === false) {
      hasHardFailure = true;
    }
  } else if (input.claimType === 'factual_research') {
    const urls = ev.groundingUrls ?? [];
    checks.push({
      id: 'grounding-urls',
      label: 'Attributed primary/web sources',
      required: true,
      passed: urls.length > 0,
      detail:
        urls.length > 0
          ? `${urls.length} grounding URL(s) attached.`
          : 'Zero grounding sources supplied.',
    });
  } else {
    const hasAnyExecProof =
      ev.testsPassed === true ||
      ev.sandboxExitOk === true ||
      (ev.groundingUrls?.length ?? 0) > 0 ||
      (ev.fileChanged === true && ev.diffRecorded === true);
    checks.push({
      id: 'execution-proof',
      label: 'Operational proof artifact',
      required: true,
      passed: hasAnyExecProof,
      detail: hasAnyExecProof
        ? 'Concrete operational proof attached.'
        : 'No test, sandbox, diff, or URL evidence supplied.',
    });
  }

  checks.push(
    {
      id: 'independent-verification',
      label: 'Independent verification confirmed',
      required: true,
      passed: ev.independentVerification === true,
      detail: ev.independentVerification
        ? 'Verified independently (Creator != Judge).'
        : 'Missing independent verification.',
    },
    {
      id: 'sha256-recorded',
      label: 'SHA-256 digest recorded',
      required: true,
      passed: Boolean(ev.artifactSha256 && /^[a-fA-F0-9]{64}$/.test(ev.artifactSha256)),
      detail: ev.artifactSha256
        ? `SHA-256 recorded (${ev.artifactSha256.slice(0, 12)}...).`
        : 'Missing 64-hex SHA-256 digest.',
      ...(ev.artifactSha256 ? {evidenceHash: ev.artifactSha256} : {}),
    }
  );

  if ((ev.contradictionsCount ?? 0) > 0) {
    hasHardFailure = true;
    checks.push({
      id: 'no-contradictions',
      label: 'Zero unresolved contradictions',
      required: true,
      passed: false,
      detail: `${ev.contradictionsCount} unresolved contradiction(s) detected.`,
    });
  } else {
    checks.push({
      id: 'no-contradictions',
      label: 'Zero unresolved contradictions',
      required: true,
      passed: true,
      detail: 'No contradictions flagged.',
    });
  }

  const positiveCheckIds = new Set(
    checks
      .filter((c) => c.id !== 'no-simulation' && c.id !== 'no-contradictions')
      .map((c) => c.id)
  );

  return finalizeReport(checks, {
    hasHardFailure,
    simulatedOnly: ev.simulatedOnly,
    positiveCheckIds,
    extraBlockers,
  });
}

/**
 * Evaluates Reality Gate status for a live 5-stage QREE pipeline execution.
 */
export function evaluatePipelineRealityGate(params: {
  workerModel: string;
  needsWebSearch: boolean;
  needsCodeSandbox: boolean;
  groundingSources: GroundingSource[];
  sandboxExecution?: SandboxExecutionResult;
  verificationReport?: VerificationReport;
  deliverableSha256?: string;
  evidenceGraphSha256?: string;
}): RealityGateReport {
  const checks: RealityGateCheck[] = [];
  let hasHardFailure = false;

  if (params.needsWebSearch) {
    const count = params.groundingSources.length;
    checks.push({
      id: 'web-grounding',
      label: 'Live search grounding sources',
      required: true,
      passed: count > 0,
      detail:
        count > 0
          ? `${count} grounded web URL(s) captured.`
          : 'Web search was required by triage, but 0 URLs were grounded.',
    });
  }

  if (params.needsCodeSandbox) {
    const sb = params.sandboxExecution;
    const passed = Boolean(sb && sb.exitOk);
    if (sb && !sb.exitOk) {
      hasHardFailure = true;
    }
    checks.push({
      id: 'sandbox-execution',
      label: 'Isolated sandbox verification',
      required: true,
      passed,
      detail: sb
        ? sb.exitOk
          ? `Sandbox passed in ${sb.durationMs}ms${sb.repairedAfterFailure ? ' (self-healed)' : ''}.`
          : `Sandbox FAILED: ${sb.error ?? 'unknown error'}.`
        : 'Sandbox was required by triage, but no run was recorded.',
      ...(sb?.artifactHash ? {evidenceHash: sb.artifactHash} : {}),
    });
  }

  const vr = params.verificationReport;
  const isIndependentJudge = Boolean(
    vr &&
      vr.judgeModel &&
      !vr.judgeModel.toLowerCase().startsWith(params.workerModel.toLowerCase() + ' ')
  );
  checks.push({
    id: 'creator-not-judge',
    label: 'Independent critic (Creator != Judge)',
    required: true,
    passed: Boolean(vr && isIndependentJudge),
    detail: vr
      ? isIndependentJudge
        ? `Worker (${params.workerModel}) audited by ${vr.judgeModel}.`
        : `Judge (${vr.judgeModel}) matches worker (${params.workerModel}) due to failover; cannot count as independent.`
      : 'No verification report generated.',
  });

  const verdictOk = vr?.verdict === 'VERIFIED';
  if (vr?.verdict === 'CONFLICT_DETECTED') {
    hasHardFailure = true;
  }
  checks.push({
    id: 'critic-verdict',
    label: 'Critic verdict clean',
    required: true,
    passed: verdictOk,
    detail: vr
      ? `Verdict=${vr.verdict}, contradictions=${vr.contradictions.length}.`
      : 'Missing critic verdict.',
  });

  const hasSha = Boolean(
    params.deliverableSha256 &&
      params.deliverableSha256.length === 64 &&
      params.evidenceGraphSha256 &&
      params.evidenceGraphSha256.length === 64
  );
  checks.push({
    id: 'provenance-hashes',
    label: 'SHA-256 deliverable & evidence graph sealed',
    required: true,
    passed: hasSha,
    detail: hasSha
      ? `Deliverable ${params.deliverableSha256!.slice(0, 12)}... / Graph ${params.evidenceGraphSha256!.slice(0, 12)}...`
      : 'Missing SHA-256 provenance seal.',
    ...(params.evidenceGraphSha256
      ? {evidenceHash: params.evidenceGraphSha256}
      : {}),
  });

  return finalizeReport(checks, {hasHardFailure});
}
