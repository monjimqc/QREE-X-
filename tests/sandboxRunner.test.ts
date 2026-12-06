import {describe, expect, it} from 'vitest';

import {
  runIsolatedJsSandbox,
  runIsolatedJsSandboxAsync,
  SANDBOX_ENGINE_LABEL,
} from '../src/server/sandboxRunner.ts';

describe('Hardened Isolated JS Sandbox (L7/L8)', () => {
  it('computes deterministic math, captures stdout, and seals SHA-256 hash', () => {
    const res = runIsolatedJsSandbox(`
      const isPrime = (n) => {
        if (n < 2) return false;
        for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
        return true;
      };
      let sum = 0;
      for (let i = 2; i < 100; i++) if (isPrime(i)) sum += i;
      console.log('prime-sum', sum);
      const result = { sumPrimesUnder100: sum };
    `);

    expect(res.exitOk).toBe(true);
    expect(res.engine).toBe(SANDBOX_ENGINE_LABEL);
    expect(res.stdout).toContain('prime-sum 1060');
    expect(JSON.parse(res.resultJson)).toEqual({sumPrimesUnder100: 1060});
    expect(res.artifactHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('supports async non-blocking execution via run()', async () => {
    const res = await runIsolatedJsSandboxAsync(`
      function run() {
        return { piApproxCheck: Math.round(Math.PI * 1000) / 1000 };
      }
    `);
    expect(res.exitOk).toBe(true);
    expect(JSON.parse(res.resultJson)).toEqual({piApproxCheck: 3.142});
  });

  it('rejects empty and oversized payloads', () => {
    const empty = runIsolatedJsSandbox('   ');
    expect(empty.exitOk).toBe(false);
    expect(empty.error).toContain('Empty sandbox payload');

    const huge = runIsolatedJsSandbox('const x = 1;\n'.repeat(4000));
    expect(huge.exitOk).toBe(false);
    expect(huge.error).toContain('Zero-Trust Policy Violation');
  });

  it('blocks naive require() and process.env access', () => {
    const res = runIsolatedJsSandbox(
      `const fs = require('fs'); const result = process.env;`
    );
    expect(res.exitOk).toBe(false);
    expect(res.error).toContain('Zero-Trust Policy Violation');
  });

  it('blocks Object["constructor"] RCE sandbox escape (regression)', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'SUPER_SECRET_CANARY_KEY_123';
    try {
      const res = runIsolatedJsSandbox(
        `const fn = Object["constructor"]("return pro" + "cess.env.GEMINI_API_KEY"); const result = { leaked: fn() };`
      );
      expect(res.exitOk).toBe(false);
      expect(res.resultJson).not.toContain('SUPER_SECRET_CANARY_KEY_123');
      expect(res.stdout).not.toContain('SUPER_SECRET_CANARY_KEY_123');
      expect(res.error).toMatch(/Code generation from strings disallowed|EvalError/i);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('blocks console["log"]["constructor"] host-function escape (regression)', () => {
    const res = runIsolatedJsSandbox(
      `const fn = console["log"]["constructor"]("return pro" + "cess.version"); const result = { leaked: fn() };`
    );
    expect(res.exitOk).toBe(false);
    expect(res.resultJson).not.toContain(process.version);
    expect(res.error).toMatch(/Code generation from strings disallowed|EvalError/i);
  });

  it('blocks function prototype constructor escape and Reflect codegen', () => {
    const res = runIsolatedJsSandbox(
      `const F = (function(){})["constructor"]; const result = F("return 1337")();`
    );
    expect(res.exitOk).toBe(false);
    expect(res.resultJson).toBe('null');
  });

  it('terminates infinite loops deterministically on timeout', async () => {
    const res = await runIsolatedJsSandboxAsync(`while (true) {}`, 150);
    expect(res.exitOk).toBe(false);
    expect(res.timedOut).toBe(true);
    expect(res.error?.toLowerCase()).toContain('timed out');
  });

  it('prevents cross-run prototype pollution', () => {
    const r1 = runIsolatedJsSandbox(`Object.prototype.polluted = "YES"; const result = { ok: true };`);
    expect(r1.exitOk).toBe(true);

    const r2 = runIsolatedJsSandbox(`const result = { polluted: ({}).polluted ?? "NO" };`);
    expect(r2.exitOk).toBe(true);
    expect(JSON.parse(r2.resultJson)).toEqual({polluted: 'NO'});
  });
});
