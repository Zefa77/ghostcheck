const statuses = new Set(['found', 'missing', 'candidate', 'unavailable']);

function requestStream(input, signal) {
  return fetch('/api/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

async function readOutcomes(response, signal, publish) {
  if (!response.ok || !response.body) throw new Error('The source batch could not be reached.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done || signal.aborted) break;
      buffer += value;
      let newline;
      while (!signal.aborted && (newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim()) publish(JSON.parse(line));
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function scanUsername(value, { checkIds, batchSize, checkNames }, { signal, onOutcome, requestBatch = requestStream }) {
  let offset = 0;
  async function worker() {
    while (offset < checkIds.length && !signal.aborted) {
      const start = offset;
      offset += batchSize;
      const pending = new Set(checkIds.slice(start, start + batchSize));
      const publish = entry => {
        if (signal.aborted || !statuses.has(entry?.result?.status) ||
            typeof entry.result.source !== 'string' || !pending.delete(entry.checkId)) return;
        onOutcome(entry);
      };
      const input = { mode: 'username-stream', value, offset: start };
      for (let attempt = 0; attempt < 2 && pending.size && !signal.aborted; attempt++) {
        try {
          const signalForBatch = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
          const response = await requestBatch(attempt ? { ...input, checkIds: [...pending] } : input, signalForBatch);
          await readOutcomes(response, signalForBatch, publish);
        } catch {
          // A partial response still counts. The next attempt asks only for outstanding checks.
        }
      }
      for (const checkId of pending) {
        publish({ checkId, result: {
          source: checkNames?.[checkId] ?? checkId, status: 'unavailable', detail: 'The source batch did not return an outcome.',
        } });
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
}
