import vm from 'node:vm';

import type {SandboxExecutionResult} from '../shared/qreeTypes.ts';

const SANDBOX_TIMEOUT_MS = 1200;
const MAX_STDOUT_CHARS = 8192;
const MAX_LINES = 64;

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

function safeFormatArg(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null ||
    value === undefined
  ) {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return '[Unserializable]';
  }
}

/**
 * Executes agent-synthesized JavaScript verification/computation code inside
 * a zero-network, zero-filesystem Node.js `vm` context with strict timeout
 * and policy guards.
 */
export function runIsolatedJsSandbox(rawCode: string): SandboxExecutionResult {
  const code = rawCode.trim();
  const startedAt = performance.now();

  if (!code) {
    return {
      code: '',
      stdout: '',
      resultJson: 'null',
      durationMs: 0,
      exitOk: false,
      repairedAfterFailure: false,
      error: 'Empty sandbox payload rejected by Policy Gate.',
    };
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(code)) {
      return {
        code,
        stdout: '',
        resultJson: 'null',
        durationMs: Math.round(performance.now() - startedAt),
        exitOk: false,
        repairedAfterFailure: false,
        error: `Zero-Trust Policy Violation: forbidden host primitive matched ${pattern.source}`,
      };
    }
  }

  const lines: string[] = [];
  let charCount = 0;
  const pushLog = (prefix: string, args: unknown[]) => {
    if (lines.length >= MAX_LINES || charCount >= MAX_STDOUT_CHARS) return;
    const line = prefix + args.map(safeFormatArg).join(' ');
    const slice = line.slice(0, MAX_STDOUT_CHARS - charCount);
    lines.push(slice);
    charCount += slice.length;
  };

  const sandboxGlobals = {
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Date,
    Map,
    Set,
    RegExp,
    Error,
    TypeError,
    RangeError,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    console: {
      log: (...args: unknown[]) => pushLog('', args),
      info: (...args: unknown[]) => pushLog('[info] ', args),
      warn: (...args: unknown[]) => pushLog('[warn] ', args),
      error: (...args: unknown[]) => pushLog('[err] ', args),
    },
    __qreeResult: undefined as unknown,
  };

  const context = vm.createContext(sandboxGlobals, {
    name: 'qree-ephemeral-vm',
    codeGeneration: {strings: false, wasm: false},
  });

  // Wrap in an isolated strict IIFE so top-level return OR last expression OR
  // global `result` / `run()` binding can return structured verification output.
  const wrapped = `
    "use strict";
    __qreeResult = (function () {
      ${code}
      if (typeof result !== 'undefined') return result;
      if (typeof output !== 'undefined') return output;
      if (typeof run === 'function') return run();
      return null;
    })();
  `;

  try {
    const script = new vm.Script(wrapped, {
      filename: 'qree-sandbox-task.js',
    });
    script.runInContext(context, {
      timeout: SANDBOX_TIMEOUT_MS,
      breakOnSigint: true,
    });

    const durationMs = Math.max(
      1,
      Math.round((performance.now() - startedAt) * 100) / 100
    );

    let resultJson = 'null';
    try {
      resultJson = JSON.stringify(sandboxGlobals.__qreeResult ?? null, null, 2);
    } catch {
      resultJson = String(sandboxGlobals.__qreeResult);
    }

    return {
      code,
      stdout: lines.join('\n'),
      resultJson,
      durationMs,
      exitOk: true,
      repairedAfterFailure: false,
    };
  } catch (error) {
    const durationMs = Math.max(
      1,
      Math.round((performance.now() - startedAt) * 100) / 100
    );
    return {
      code,
      stdout: lines.join('\n'),
      resultJson: 'null',
      durationMs,
      exitOk: false,
      repairedAfterFailure: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
