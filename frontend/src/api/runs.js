import { apiRequest } from './client';

export async function createRun(projectId, maxIterations = 5, customInstructions = '') {
  const payload = {
    project_id: projectId,
    max_iterations: maxIterations,
  };
  const trimmed = typeof customInstructions === 'string' ? customInstructions.trim() : '';
  if (trimmed) {
    payload.custom_instructions = trimmed;
  }
  return apiRequest('/api/runs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function startRepair(runId) {
  return apiRequest(`/api/runs/${runId}/repair`, {
    method: 'POST',
  });
}

export async function cancelRun(runId) {
  return apiRequest(`/api/runs/${runId}/cancel`, {
    method: 'POST',
  });
}

export async function deleteRun(runId) {
  return apiRequest(`/api/runs/${encodeURIComponent(runId)}`, {
    method: 'DELETE',
  });
}

export async function retryRun(runId, { maxIterations = null, customInstructions = undefined } = {}) {
  const payload = {};
  if (typeof maxIterations === 'number' && !Number.isNaN(maxIterations)) {
    payload.max_iterations = maxIterations;
  }
  if (customInstructions !== undefined) {
    payload.custom_instructions = typeof customInstructions === 'string' ? customInstructions.trim() : '';
  }
  return apiRequest(`/api/runs/${encodeURIComponent(runId)}/retry`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getRunStatus(runId) {
  return apiRequest(`/api/runs/${runId}/status`);
}

export async function getRunResults(runId) {
  return apiRequest(`/api/runs/${runId}/results`);
}

export async function downloadRunZip(runId) {
  return apiRequest(`/api/runs/${encodeURIComponent(runId)}/download`);
}

export async function downloadRunPatch(runId) {
  return apiRequest(`/api/runs/${encodeURIComponent(runId)}/patch`);
}

export async function downloadRunReport(runId) {
  return apiRequest(`/api/runs/${encodeURIComponent(runId)}/report`);
}

export async function listRuns(limit = 50, offset = 0) {
  return apiRequest(`/api/runs?limit=${limit}&offset=${offset}`);
}

export async function listActiveRuns() {
  return apiRequest('/api/runs/active');
}

export async function listHistoryRuns(status = null, limit = 50, offset = 0) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (status) params.set('status', status);
  return apiRequest(`/api/runs/history?${params.toString()}`);
}
