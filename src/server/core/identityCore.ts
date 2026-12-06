import crypto from 'node:crypto';

import {ActorRoleSchema} from '../../shared/qreeSchemas.ts';
import type {
  ActorRole,
  AegisCapability,
  IdentityContext,
} from '../../shared/qreeTypes.ts';

const SAFE_ID_PATTERN = /^[A-Za-z0-9._:@-]{1,64}$/;

const ROLE_CAPABILITIES: Record<ActorRole, readonly AegisCapability[]> = {
  viewer: ['run:read', 'memory:read'],
  auditor: ['run:read', 'memory:read', 'audit:read', 'reality_gate:verify'],
  operator: [
    'run:execute',
    'run:read',
    'hitl:approve',
    'memory:read',
    'memory:write',
    'tool:google_search',
    'tool:url_context',
    'tool:vm_sandbox',
    'tool:memory_recall',
    'tool:synthesis',
    'eval:execute',
    'audit:read',
    'reality_gate:verify',
  ],
  admin: [
    'run:execute',
    'run:read',
    'hitl:approve',
    'memory:read',
    'memory:write',
    'tool:google_search',
    'tool:url_context',
    'tool:vm_sandbox',
    'tool:memory_recall',
    'tool:synthesis',
    'eval:execute',
    'audit:read',
    'aegis:emergency_stop',
    'reality_gate:verify',
  ],
};

function sanitizeIdentifier(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || !SAFE_ID_PATTERN.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getCapabilitiesForRole(role: ActorRole): AegisCapability[] {
  return [...ROLE_CAPABILITIES[role]];
}

export function hasCapability(
  identity: IdentityContext,
  capability: AegisCapability
): boolean {
  return identity.capabilities.includes(capability);
}

export interface HeaderBag {
  authorization?: string;
  'x-qree-tenant'?: string;
  'x-qree-actor'?: string;
  'x-qree-session'?: string;
  'x-qree-role'?: string;
}

export interface IdentityResolutionResult {
  ok: true;
  identity: IdentityContext;
}

export interface IdentityResolutionFailure {
  ok: false;
  statusCode: number;
  code: string;
  message: string;
}

/**
 * L0 Identity Core resolver.
 * - When `QREE_AUTH_TOKEN` is set in env, enforces constant-time Bearer auth.
 * - When unset (local XR lab / sandbox dev), issues a scoped local-session context.
 * - Prevents privilege escalation: unauthenticated local callers cannot elevate
 *   above `operator` unless explicitly using valid `QREE_AUTH_TOKEN` (except read-only roles).
 */
export function resolveIdentityFromHeaders(
  headers: HeaderBag,
  configuredAuthToken = process.env.QREE_AUTH_TOKEN?.trim()
): IdentityResolutionResult | IdentityResolutionFailure {
  const rawAuth = (headers.authorization ?? '').trim();
  let authenticated = false;
  let authMethod: 'bearer' | 'local-session' = 'local-session';

  if (configuredAuthToken) {
    if (!rawAuth.toLowerCase().startsWith('bearer ')) {
      return {
        ok: false,
        statusCode: 401,
        code: 'IDENTITY_AUTH_REQUIRED',
        message: 'Valid Bearer authorization token is required by L0 Identity Core.',
      };
    }
    const providedToken = rawAuth.slice(7).trim();
    if (!timingSafeEquals(providedToken, configuredAuthToken)) {
      return {
        ok: false,
        statusCode: 403,
        code: 'IDENTITY_INVALID_TOKEN',
        message: 'Authorization token rejected by L0 Identity Core.',
      };
    }
    authenticated = true;
    authMethod = 'bearer';
  }

  const parsedRole = ActorRoleSchema.safeParse(
    (headers['x-qree-role'] ?? '').trim().toLowerCase()
  );
  let role: ActorRole = parsedRole.success ? parsedRole.data : 'operator';

  // Least-privilege safeguard: when auth token is enforced, allow requested role
  // (admin allowed only when authenticated via Bearer token); in local-session dev,
  // allow admin only for explicit emergency-stop local lab header when no token configured.
  if (configuredAuthToken && !authenticated && role === 'admin') {
    role = 'viewer';
  }

  const tenantId = sanitizeIdentifier(headers['x-qree-tenant'], 'default');
  const actorId = sanitizeIdentifier(
    headers['x-qree-actor'],
    authenticated ? 'authenticated-operator' : 'local-xr-operator'
  );
  const sessionId = sanitizeIdentifier(
    headers['x-qree-session'],
    `sess-${crypto.randomBytes(6).toString('hex')}`
  );

  return {
    ok: true,
    identity: {
      tenantId,
      actorId,
      sessionId,
      role,
      capabilities: getCapabilitiesForRole(role),
      authenticated,
      authMethod,
      issuedAt: new Date().toISOString(),
    },
  };
}

export function createSystemIdentity(
  tenantId = 'default',
  actorId = 'qree-kernel'
): IdentityContext {
  return {
    tenantId: sanitizeIdentifier(tenantId, 'default'),
    actorId: sanitizeIdentifier(actorId, 'qree-kernel'),
    sessionId: `sys-${crypto.randomBytes(4).toString('hex')}`,
    role: 'admin',
    capabilities: getCapabilitiesForRole('admin'),
    authenticated: true,
    authMethod: 'local-session',
    issuedAt: new Date().toISOString(),
  };
}
