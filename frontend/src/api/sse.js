import { useState, useEffect, useRef, useCallback } from 'react';
import { getAuthHeaders } from './client';
import { getRunStatus } from './runs';

const TERMINAL_STATUSES = [
  'passed',
  'already_passing',
  'failed',
  'stalled',
  'error',
  'cancelled',
  'partially_repaired',
  'reviewer_rejected',
  'test_error',
  'timeout',
];

/**
 * Custom React hook connecting to Fixsembly Server-Sent Events (SSE)
 * over fetch() so JWT and guest session headers are sent securely,
 * with automatic fallback to REST polling if streaming disconnects.
 */
export function useRunStream(runId, { enabled = true, onComplete = null } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const abortControllerRef = useRef(null);
  const pollingIntervalRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!runId) return null;
    const latest = await getRunStatus(runId);
    setData(latest);
    return latest;
  }, [runId]);

  useEffect(() => {
    if (!runId || !enabled) {
      return undefined;
    }

    let cancelled = false;
    setIsStreaming(true);
    setError(null);

    function stopPolling() {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    }

    function startPollingFallback() {
      if (cancelled || pollingIntervalRef.current) return;

      pollingIntervalRef.current = setInterval(async () => {
        if (cancelled) return;
        try {
          const status = await getRunStatus(runId);
          if (cancelled) return;
          setData(status);
          setError(null);

          if (TERMINAL_STATUSES.includes(status.status)) {
            stopPolling();
            setIsStreaming(false);
            onCompleteRef.current?.(status);
          }
        } catch (err) {
          if (cancelled) return;
          setError(err.message || 'Failed to poll run status');
          if (err.status === 403 || err.status === 404) {
            stopPolling();
            setIsStreaming(false);
          }
        }
      }, 2000);
    }

    async function connectStream() {
      let alreadyTerminal = false;
      try {
        const initialData = await getRunStatus(runId);
        if (cancelled) return;
        setData(initialData);
        if (TERMINAL_STATUSES.includes(initialData.status)) {
          alreadyTerminal = true;
          setIsStreaming(false);
          onCompleteRef.current?.(initialData);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        if (err.status === 403 || err.status === 404) {
          setError(err.message);
          setIsStreaming(false);
          return;
        }
        console.warn('[SSE] Initial status check failed, trying stream:', err);
      }

      if (alreadyTerminal || cancelled) return;

      const base = import.meta.env.VITE_BACKEND_URL || '';
      const streamUrl = `${base}/api/runs/${encodeURIComponent(runId)}/stream`;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const response = await fetch(streamUrl, {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            ...getAuthHeaders(),
          },
          signal: controller.signal,
        });

        if (!response.ok) {
          if (response.status === 403 || response.status === 404) {
            setError(`Stream rejected (${response.status})`);
            setIsStreaming(false);
            return;
          }
          throw new Error(`Stream failed with HTTP ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          startPollingFallback();
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';

        const handleEventBlock = (block) => {
          const lines = block.split(/\r?\n/);
          let eventType = 'message';
          const dataLines = [];

          for (const line of lines) {
            if (!line || line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }

          if (dataLines.length === 0) return;
          const rawData = dataLines.join('\n');

          if (eventType === 'status') {
            try {
              const payload = JSON.parse(rawData);
              setData(payload);
              setError(null);
              if (TERMINAL_STATUSES.includes(payload.status)) {
                setIsStreaming(false);
                controller.abort();
                onCompleteRef.current?.(payload);
              }
            } catch (parseErr) {
              console.error('[SSE] Failed to parse status payload:', parseErr);
            }
          } else if (eventType === 'complete') {
            setIsStreaming(false);
            controller.abort();
            getRunStatus(runId)
              .then((finalStatus) => {
                if (cancelled) return;
                setData(finalStatus);
                onCompleteRef.current?.(finalStatus);
              })
              .catch(() => {});
          } else if (eventType === 'error') {
            try {
              const errPayload = JSON.parse(rawData);
              setError(errPayload.error || 'SSE stream error');
            } catch {
              setError('SSE stream error');
            }
            setIsStreaming(false);
            controller.abort();
          }
        };

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            handleEventBlock(block);
          }
        }

        if (!cancelled && !controller.signal.aborted) {
          startPollingFallback();
        }
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        console.warn('[SSE] Stream disconnected, switching to polling fallback:', err);
        startPollingFallback();
      }
    }

    connectStream();

    return () => {
      cancelled = true;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      stopPolling();
      setIsStreaming(false);
    };

    connect();

    return () => {
      stopped = true;
      controller.abort();
      if (pollingTimer) clearInterval(pollingTimer);
    };
  }, [runId, enabled]);

  return { data, error, isStreaming, refresh };
}
