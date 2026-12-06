import {GoogleGenAI, ThinkingLevel} from '@google/genai';
import OpenAI from 'openai';

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';
let cachedOpenAIClient: OpenAI | null = null;
let cachedOpenAIKey = '';

export const QREE_MODELS = {
  FAST_ROUTER: process.env.QREE_MODEL_FAST?.trim() || 'gemini-3.1-flash-lite',
  REASONING_CORE:
    process.env.QREE_MODEL_REASONING?.trim() || 'gemini-4-hydrogen',
  EMBEDDING: process.env.QREE_MODEL_EMBEDDING?.trim() || 'gemini-embedding-2',
} as const;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function isOpenAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured in environment secrets. Add GEMINI_API_KEY in Settings > Secrets to execute live QREE-X runs.'
    );
    (err as Error & {code?: string; statusCode?: number}).code =
      'MISSING_GEMINI_API_KEY';
    (err as Error & {code?: string; statusCode?: number}).statusCode = 503;
    throw err;
  }
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'qree-x-spatial-agent-os',
        },
      },
    });
  }
  return cachedGeminiClient;
}

export function getOptionalOpenAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedOpenAIClient || cachedOpenAIKey !== apiKey) {
    cachedOpenAIKey = apiKey;
    cachedOpenAIClient = new OpenAI({apiKey});
  }
  return cachedOpenAIClient;
}

export async function withExponentialRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const status = extractHttpStatus(error);
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      const transientNetwork =
        msg.includes('fetch failed') ||
        msg.includes('econnreset') ||
        msg.includes('etimedout') ||
        msg.includes('socket');
      const retryable =
        transientNetwork || status === 429 || status === 503 || status === 504;
      if (!retryable || attempt === maxRetries) {
        throw error;
      }
      const delayMs = 450 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function generateWithModelFailover(params: {
  primaryModel: string;
  fallbackModel?: string;
  contents: string;
  config?: Record<string, unknown>;
}): Promise<{
  response: Awaited<
    ReturnType<ReturnType<typeof getGeminiClient>['models']['generateContent']>
  >;
  modelUsed: string;
  failoverNote?: string;
}> {
  const ai = getGeminiClient();
  try {
    const response = await withExponentialRetry(
      () =>
        ai.models.generateContent({
          model: params.primaryModel,
          contents: params.contents,
          config: params.config as never,
        }),
      1
    );
    return {response, modelUsed: params.primaryModel};
  } catch (error) {
    const status = extractHttpStatus(error);
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    const shouldFailover =
      Boolean(params.fallbackModel) &&
      params.fallbackModel !== params.primaryModel &&
      (status === 503 ||
        status === 504 ||
        status === 429 ||
        msg.includes('unavailable') ||
        msg.includes('high demand') ||
        msg.includes('fetch failed'));

    if (!shouldFailover || !params.fallbackModel) {
      throw error;
    }

    const fallbackConfig = params.config ? {...params.config} : undefined;
    if (fallbackConfig && params.fallbackModel === QREE_MODELS.FAST_ROUTER) {
      delete fallbackConfig.thinkingConfig;
    } else if (
      fallbackConfig &&
      params.fallbackModel === QREE_MODELS.REASONING_CORE &&
      !fallbackConfig.thinkingConfig
    ) {
      fallbackConfig.thinkingConfig = {thinkingLevel: ThinkingLevel.LOW};
    }

    const response = await withExponentialRetry(
      () =>
        ai.models.generateContent({
          model: params.fallbackModel!,
          contents: params.contents,
          config: fallbackConfig as never,
        }),
      1
    );
    return {
      response,
      modelUsed: params.fallbackModel,
      failoverNote: `Primary ${params.primaryModel} unavailable (${status ?? 'network'}); Model Fabric failed over to ${params.fallbackModel}.`,
    };
  }
}

export function extractHttpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (typeof record.code === 'number') return record.code;
  return undefined;
}

export function extractErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const code = (error as Record<string, unknown>).code;
  return typeof code === 'string' ? code : undefined;
}

export function formatApiError(error: unknown): {
  message: string;
  code: string;
  statusCode: number;
} {
  const status = extractHttpStatus(error) ?? 500;
  const errorCode = extractErrorCode(error);
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? 'Unknown error');

  if (
    errorCode === 'MISSING_GEMINI_API_KEY' ||
    rawMessage.includes('MISSING_GEMINI_API_KEY')
  ) {
    return {
      message: rawMessage,
      code: 'MISSING_GEMINI_API_KEY',
      statusCode: 503,
    };
  }
  if (
    errorCode === 'AEGIS_BLOCKED' ||
    errorCode === 'AEGIS_EMERGENCY_STOP' ||
    errorCode === 'RUN_ABORTED'
  ) {
    return {
      message: rawMessage,
      code: errorCode,
      statusCode: status >= 400 && status < 600 ? status : 403,
    };
  }
  if (
    rawMessage.includes('PERMISSION_DENIED') ||
    status === 403 ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      message:
        'Gemini API authentication failed (403/400). Verify GEMINI_API_KEY in Settings > Secrets.',
      code: 'GEMINI_AUTH_ERROR',
      statusCode: status === 403 ? 403 : 400,
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      message:
        'Gemini API quota exhausted (429). Retry shortly or upgrade your key tier in Settings > Secrets.',
      code: 'GEMINI_QUOTA_EXHAUSTED',
      statusCode: 429,
    };
  }
  if (status === 503) {
    return {
      message:
        'Upstream Gemini model is temporarily experiencing high demand (503). Retry in a moment.',
      code: 'GEMINI_TEMPORARY_UNAVAILABLE',
      statusCode: 503,
    };
  }
  return {
    message: rawMessage,
    code: 'QREE_EXECUTION_ERROR',
    statusCode: status >= 400 && status < 600 ? status : 500,
  };
}
