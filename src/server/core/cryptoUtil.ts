import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_RUNTIME_DIR = path.resolve(process.cwd(), '.qree-runtime');

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    if (record[key] !== undefined) {
      sorted[key] = canonicalize(record[key]);
    }
  }
  return sorted;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function sha256Hex(input: string | Buffer | unknown): string {
  const payload =
    typeof input === 'string' || Buffer.isBuffer(input)
      ? input
      : canonicalJson(input);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function resolveConfinedPath(baseDir: string, ...segments: string[]): string {
  const normalizedBase = path.resolve(baseDir);
  const candidate = path.resolve(normalizedBase, ...segments);
  if (
    candidate !== normalizedBase &&
    !candidate.startsWith(normalizedBase + path.sep)
  ) {
    throw new Error(
      `Path confinement violation: "${candidate}" escapes "${normalizedBase}".`
    );
  }
  return candidate;
}

export async function atomicWriteFile(
  baseDir: string,
  targetPath: string,
  content: string
): Promise<void> {
  const safeTarget = resolveConfinedPath(baseDir, path.relative(baseDir, targetPath));
  const dir = path.dirname(safeTarget);
  resolveConfinedPath(baseDir, path.relative(baseDir, dir));
  await fs.mkdir(dir, {recursive: true});
  const tmpPath = `${safeTarget}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');
  await fs.rename(tmpPath, safeTarget);
}
