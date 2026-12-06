import type {
  QreeEvalSuiteResult,
  QreeHealthStatus,
  QreeLiveRunSummary,
  QreeMemoryRecord,
  QreeSseEvent,
} from '../shared/qreeTypes';

export async function fetchQreeHealth(): Promise<QreeHealthStatus> {
  const res = await fetch('/api/qree/health');
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return (await res.json()) as QreeHealthStatus;
}

export async function fetchQreeMemory(): Promise<QreeMemoryRecord[]> {
  const res = await fetch('/api/qree/memory');
  if (!res.ok) {
    throw new Error(`Memory fetch failed (${res.status})`);
  }
  const data = (await res.json()) as {records?: QreeMemoryRecord[]};
  return Array.isArray(data.records) ? data.records : [];
}

export async function fetchQreeRuns(): Promise<QreeLiveRunSummary[]> {
  const res = await fetch('/api/qree/runs');
  if (!res.ok) {
    throw new Error(`Runs fetch failed (${res.status})`);
  }
  const data = (await res.json()) as {runs?: QreeLiveRunSummary[]};
  return Array.isArray(data.runs) ? data.runs : [];
}

export async function submitHitlDecision(
  runId: string,
  approved: boolean,
  note?: string
): Promise<{found: boolean; message: string}> {
  const res = await fetch(`/api/qree/runs/${encodeURIComponent(runId)}/hitl`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({approved, note}),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    found?: boolean;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(payload.message || `HITL submission failed (${res.status})`);
  }
  return {
    found: Boolean(payload.found),
    message: payload.message || 'HITL decision recorded.',
  };
}

export async function runLiveEvalGate(): Promise<QreeEvalSuiteResult> {
  const res = await fetch('/api/qree/eval/regression', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
  });
  const payload = (await res.json().catch(() => ({}))) as
    | QreeEvalSuiteResult
    | {message?: string; code?: string};
  if (!res.ok) {
    throw new Error(
      (payload as {message?: string}).message ||
        `Live evaluation failed (${res.status})`
    );
  }
  return payload as QreeEvalSuiteResult;
}

export async function runDeterministicEvalGate(): Promise<QreeEvalSuiteResult> {
  const res = await fetch('/api/qree/eval/deterministic', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
  });
  const payload = (await res.json().catch(() => ({}))) as
    | QreeEvalSuiteResult
    | {message?: string};
  if (!res.ok) {
    throw new Error(
      (payload as {message?: string}).message ||
        `Deterministic evaluation failed (${res.status})`
    );
  }
  return payload as QreeEvalSuiteResult;
}

export async function runQreeMissionStream(
  params: {
    goal: string;
    routerBias: number;
    strictHitl: boolean;
  },
  onEvent: (event: QreeSseEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/qree/run', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      message?: string;
      code?: string;
    };
    throw new Error(errBody.message || `Run failed with HTTP ${res.status}`);
  }

  if (!res.body) {
    throw new Error('Server did not return an event stream.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, {stream: true});

    let boundaryIdx = buffer.indexOf('\n\n');
    while (boundaryIdx !== -1) {
      const frame = buffer.slice(0, boundaryIdx);
      buffer = buffer.slice(boundaryIdx + 2);
      boundaryIdx = buffer.indexOf('\n\n');

      const dataLines = frame
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim());
      if (dataLines.length === 0) continue;

      const rawJson = dataLines.join('\n');
      try {
        const parsed = JSON.parse(rawJson) as QreeSseEvent;
        onEvent(parsed);
      } catch (err) {
        console.warn('Malformed SSE event frame:', err);
      }
    }
  }
}
