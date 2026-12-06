import {execFile, spawnSync} from 'node:child_process';

import type {SandboxExecutionResult} from '../shared/qreeTypes.ts';
import {sha256Hex} from './core/cryptoUtil.ts';

export const SANDBOX_ENGINE_LABEL =
  'isolated-child-node-permission (zero-fs, zero-env, no-codegen)';

const DEFAULT_TIMEOUT_MS = 1200;
const PROCESS_OVERHEAD_MS = 500;
const MAX_CODE_CHARS = 32_768;
const MAX_STDOUT_CHARS = 8_192;
const MAX_BUFFER_BYTES = 128 * 1024;
const MAX_HEAP_MB = 64;

const FORBIDDEN_PATTERNS: RegExp[] = [
  /\brequire\s*\(/,
  /\bprocess\b/,
  /\bchild_process\b/,
  /\bglobalThis\b/,
  /\bFunction\s*\(/,
  /\beval\s*\(/,
  /\bimport\s*\(/,
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
];

// Executed inside an ephemeral child Node.js process spawned with:
//   --permission --disallow-code-generation-from-strings --max-old-space-size=64
//   env: {}
// User code runs inside a null-prototype vm context with NO host intrinsics
// and NO host functions passed across the realm boundary.
const CHILD_RUNNER_SCRIPT = String.raw`
'use strict';
const vm = require('node:vm');

const rawB64 = process.argv[1] || '';
const timeoutMs = Math.max(50, Math.min(5000, Number(process.argv[2]) || 1200));
const userCode = Buffer.from(rawB64, 'base64').toString('utf8');

const ctx = vm.createContext(Object.create(null), {
  name: 'qree-ephemeral-isolated-realm',
  codeGeneration: { strings: false, wasm: false },
});

const innerBootstrap = [
  '"use strict";',
  'const __logs = [];',
  'let __chars = 0;',
  'const __MAX_LINES = 64;',
  'const __MAX_CHARS = 8192;',
  'const __fmt = (v) => {',
  '  if (typeof v === "string") return v;',
  '  if (v === null || v === undefined || typeof v === "number" || typeof v === "boolean") return String(v);',
  '  try { return JSON.stringify(v); } catch { return "[Unserializable]"; }',
  '};',
  'const __push = (prefix, args) => {',
  '  if (__logs.length >= __MAX_LINES || __chars >= __MAX_CHARS) return;',
  '  const line = prefix + args.map(__fmt).join(" ");',
  '  const slice = line.slice(0, __MAX_CHARS - __chars);',
  '  __logs.push(slice);',
  '  __chars += slice.length;',
  '};',
  'const console = Object.freeze({',
  '  log: (...a) => __push("", a),',
  '  info: (...a) => __push("[info] ", a),',
  '  warn: (...a) => __push("[warn] ", a),',
  '  error: (...a) => __push("[err] ", a),',
  '});',
  'Object.defineProperty(globalThis, "console", { value: console, writable: false, configurable: false });',
  'Object.defineProperty(globalThis, "__qreeExec", {',
  '  enumerable: false,',
  '  writable: false,',
  '  configurable: false,',
  '  value: function(fn) {',
  '    try {',
  '      const val = fn();',
  '      let resultJson = "null";',
  '      try {',
  '        const s = JSON.stringify(val === undefined ? null : val, null, 2);',
  '        resultJson = typeof s === "string" ? s : "null";',
  '      } catch {',
  '        resultJson = JSON.stringify(String(val));',
  '      }',
      '      if (resultJson.length > 32768) {',
  '        resultJson = resultJson.slice(0, 32768) + String.fromCharCode(10) + "/* truncated */";',
  '      }',
  '      return JSON.stringify({ ok: true, stdout: __logs.join(String.fromCharCode(10)), resultJson });',
  '    } catch (err) {',
  '      const msg = (err && typeof err.message === "string") ? (err.name ? err.name + ": " + err.message : err.message) : String(err);',
  '      return JSON.stringify({ ok: false, stdout: __logs.join(String.fromCharCode(10)), resultJson: "null", error: msg });',
  '    }',
  '  }',
  '});',
].join('\n');

try {
  new vm.Script(innerBootstrap, { filename: 'qree-bootstrap.js' }).runInContext(ctx, {
    timeout: 400,
    breakOnSigint: true,
  });

  const wrappedUser = [
    '"use strict";',
    '__qreeExec(function() {',
    userCode,
    ';',
    'if (typeof result !== "undefined") return result;',
    'if (typeof output !== "undefined") return output;',
    'if (typeof run === "function") return run();',
    'return null;',
    '});',
  ].join('\n');

  const script = new vm.Script(wrappedUser, {
    filename: 'qree-sandbox-task.js',
  });
  const serialized = script.runInContext(ctx, {
    timeout: timeoutMs,
    breakOnSigint: true,
  });
  process.stdout.write(String(serialized));
} catch (err) {
  const msg = err && err.message ? err.message : String(err);
  process.stdout.write(JSON.stringify({
    ok: false,
    stdout: '',
    resultJson: 'null',
    error: msg,
  }));
}
`;

interface ChildPayload {
  ok: boolean;
  stdout?: string;
  resultJson?: string;
  error?: string;
}

function buildArtifactHash(
  code: string,
  stdout: string,
  resultJson: string,
  exitOk: boolean
): string {
  return sha256Hex({code, stdout, resultJson, exitOk, engine: SANDBOX_ENGINE_LABEL});
}

function preflightCheck(
  rawCode: string,
  startedAt: number
): SandboxExecutionResult | null {
  const code = rawCode.trim();
  if (!code) {
    return {
      code: '',
      stdout: '',
      resultJson: 'null',
      durationMs: 0,
      exitOk: false,
      repairedAfterFailure: false,
      error: 'Empty sandbox payload rejected by Policy Gate.',
      engine: SANDBOX_ENGINE_LABEL,
      artifactHash: buildArtifactHash('', '', 'null', false),
    };
  }

  if (code.length > MAX_CODE_CHARS) {
    const durationMs = Math.round(performance.now() - startedAt);
    return {
      code: code.slice(0, 512),
      stdout: '',
      resultJson: 'null',
      durationMs,
      exitOk: false,
      repairedAfterFailure: false,
      error: `Zero-Trust Policy Violation: payload exceeds ${MAX_CODE_CHARS} character cap.`,
      engine: SANDBOX_ENGINE_LABEL,
      artifactHash: buildArtifactHash(code, '', 'null', false),
    };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(code)) {
      const durationMs = Math.round(performance.now() - startedAt);
      return {
        code,
        stdout: '',
        resultJson: 'null',
        durationMs,
        exitOk: false,
        repairedAfterFailure: false,
        error: `Zero-Trust Policy Violation: forbidden host primitive matched ${pattern.source}`,
        engine: SANDBOX_ENGINE_LABEL,
        artifactHash: buildArtifactHash(code, '', 'null', false),
      };
    }
  }

  return null;
}

function parseChildOutcome(params: {
  code: string;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  signal: string | null;
  startedAt: number;
  spawnError?: string;
}): SandboxExecutionResult {
  const durationMs = Math.max(
    1,
    Math.round((performance.now() - params.startedAt) * 100) / 100
  );

  if (params.timedOut || params.signal === 'SIGKILL') {
    const error = 'Sandbox execution timed out and was terminated (SIGKILL).';
    return {
      code: params.code,
      stdout: '',
      resultJson: 'null',
      durationMs,
      exitOk: false,
      repairedAfterFailure: false,
      timedOut: true,
      error,
      engine: SANDBOX_ENGINE_LABEL,
      artifactHash: buildArtifactHash(params.code, '', 'null', false),
    };
  }

  const trimmedOut = (params.stdout ?? '').trim();
  if (trimmedOut) {
    try {
      const parsed = JSON.parse(trimmedOut) as ChildPayload;
      const outLog = (parsed.stdout ?? '').slice(0, MAX_STDOUT_CHARS);
      const resJson = parsed.resultJson ?? 'null';
      if (parsed.ok) {
        return {
          code: params.code,
          stdout: outLog,
          resultJson: resJson,
          durationMs,
          exitOk: true,
          repairedAfterFailure: false,
          engine: SANDBOX_ENGINE_LABEL,
          artifactHash: buildArtifactHash(params.code, outLog, resJson, true),
        };
      }
      const errMsg = parsed.error || 'Sandbox script failed.';
      const isVmTimeout = errMsg.toLowerCase().includes('timed out');
      return {
        code: params.code,
        stdout: outLog,
        resultJson: 'null',
        durationMs,
        exitOk: false,
        repairedAfterFailure: false,
        timedOut: isVmTimeout,
        error: errMsg,
        engine: SANDBOX_ENGINE_LABEL,
        artifactHash: buildArtifactHash(params.code, outLog, 'null', false),
      };
    } catch {
      // Fall through to generic error below
    }
  }

  const fallbackErr =
    params.spawnError ||
    params.stderr.trim().split('\n').slice(-2).join(' ') ||
    'Isolated sandbox terminated without structured output.';
  return {
    code: params.code,
    stdout: '',
    resultJson: 'null',
    durationMs,
    exitOk: false,
    repairedAfterFailure: false,
    error: fallbackErr.slice(0, 600),
    engine: SANDBOX_ENGINE_LABEL,
    artifactHash: buildArtifactHash(params.code, '', 'null', false),
  };
}

function buildChildArgs(code: string, timeoutMs: number): string[] {
  const encoded = Buffer.from(code, 'utf8').toString('base64');
  return [
    '--permission',
    '--disallow-code-generation-from-strings',
    `--max-old-space-size=${MAX_HEAP_MB}`,
    '-e',
    CHILD_RUNNER_SCRIPT,
    encoded,
    String(timeoutMs),
  ];
}

/**
 * Synchronous isolated JavaScript sandbox runner.
 * Spawns an ephemeral child Node 22 process with `--permission`,
 * `--disallow-code-generation-from-strings`, empty `env: {}`, memory cap,
 * null-prototype `vm` context (no host intrinsics), and `SIGKILL` timeout.
 */
export function runIsolatedJsSandbox(
  rawCode: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): SandboxExecutionResult {
  const startedAt = performance.now();
  const preflight = preflightCheck(rawCode, startedAt);
  if (preflight) return preflight;

  const code = rawCode.trim();
  const clampedTimeout = Math.max(50, Math.min(5000, timeoutMs));
  const res = spawnSync(process.execPath, buildChildArgs(code, clampedTimeout), {
    env: {},
    timeout: clampedTimeout + PROCESS_OVERHEAD_MS,
    killSignal: 'SIGKILL',
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const timedOut =
    (res.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  return parseChildOutcome({
    code,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    timedOut,
    signal: res.signal ?? null,
    startedAt,
    spawnError: res.error && !timedOut ? res.error.message : undefined,
  });
}

/**
 * Non-blocking isolated JavaScript sandbox runner for Express/SSE pipelines.
 */
export function runIsolatedJsSandboxAsync(
  rawCode: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<SandboxExecutionResult> {
  const startedAt = performance.now();
  const preflight = preflightCheck(rawCode, startedAt);
  if (preflight) return Promise.resolve(preflight);

  const code = rawCode.trim();
  const clampedTimeout = Math.max(50, Math.min(5000, timeoutMs));

  return new Promise((resolve) => {
    execFile(
      process.execPath,
      buildChildArgs(code, clampedTimeout),
      {
        env: {},
        timeout: clampedTimeout + PROCESS_OVERHEAD_MS,
        killSignal: 'SIGKILL',
        encoding: 'utf8',
        maxBuffer: MAX_BUFFER_BYTES,
      },
      (error, stdout, stderr) => {
        const execErr = error as
          | (NodeJS.ErrnoException & {killed?: boolean; signal?: string | null})
          | null;
        const timedOut = Boolean(
          execErr?.killed ||
            execErr?.code === 'ETIMEDOUT' ||
            execErr?.signal === 'SIGKILL'
        );
        resolve(
          parseChildOutcome({
            code,
            stdout: stdout ?? '',
            stderr: stderr ?? '',
            timedOut,
            signal: execErr?.signal ?? null,
            startedAt,
            spawnError: execErr && !timedOut ? execErr.message : undefined,
          })
        );
      }
    );
  });
}
