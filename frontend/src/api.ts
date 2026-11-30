import type {
  AssistantSuggestionRequest, AssistantSuggestionResponse,
  Experiment, ExperimentCreate, Run, RunCreate, WorkflowGraph,
} from './contracts';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8000/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  experiments: () => request<Experiment[]>('/experiments'),
  createExperiment: (payload: ExperimentCreate) => request<Experiment>('/experiments', { method: 'POST', body: JSON.stringify(payload) }),
  createRun: (id: string, payload: RunCreate) => request<Run>(`/experiments/${id}/runs`, { method: 'POST', body: JSON.stringify(payload) }),
  tuneLocalModel: (id: string) => request<Run[]>(`/experiments/${id}/tune`, { method: 'POST' }),
  tuneCsv: (id: string, file: File, targetColumn: string) => {
    const form = new FormData();
    form.set('file', file);
    form.set('target_column', targetColumn);
    return request<Run[]>(`/experiments/${id}/tune-csv`, { method: 'POST', body: form });
  },
  graph: () => request<WorkflowGraph>('/graph'),
  assistantSuggest: (payload: AssistantSuggestionRequest) =>
    request<AssistantSuggestionResponse>('/assistant/suggest', {
      method: 'POST', body: JSON.stringify(payload),
    }),
};
