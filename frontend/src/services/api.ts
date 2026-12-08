import type {
  AnalyticsResponse,
  BookmarkItem,
  DocumentDetailResponse,
  DocumentRecord,
  DocumentUploadResponse,
  HealthResponse,
  SearchHistoryItem,
  SearchRequest,
  SearchResponse,
  SettingsResponse,
} from '../types/api';

const BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>('/health'),

  listDocuments: (params?: { collection?: string; file_type?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.collection) qs.set('collection', params.collection);
    if (params?.file_type) qs.set('file_type', params.file_type);
    if (params?.status) qs.set('status', params.status);
    const q = qs.toString();
    return request<DocumentRecord[]>(`/documents${q ? `?${q}` : ''}`);
  },

  getDocument: (id: string) => request<DocumentDetailResponse>(`/documents/${encodeURIComponent(id)}`),

  getDocumentFileUrl: (id: string) => `${BASE}/documents/${encodeURIComponent(id)}/file`,

  uploadDocuments: (files: File[], collection = 'General') => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    form.append('collection', collection);
    return request<DocumentUploadResponse>('/documents/upload', {
      method: 'POST',
      body: form,
    });
  },

  deleteDocument: (id: string) =>
    request<{ status: string }>(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  reindexDocument: (id: string) =>
    request<{ status: string }>(`/documents/${encodeURIComponent(id)}/reindex`, { method: 'POST' }),

  search: (payload: SearchRequest) =>
    request<SearchResponse>('/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  searchHistory: (limit = 25) => request<SearchHistoryItem[]>(`/search/history?limit=${limit}`),

  clearSearchHistory: () => request<{ status: string }>('/search/history', { method: 'DELETE' }),

  searchSuggestions: (q = '') =>
    request<string[]>(`/search/suggestions?q=${encodeURIComponent(q)}`),

  listBookmarks: () => request<BookmarkItem[]>('/bookmarks'),

  createBookmark: (payload: { chunk_id: string; document_id: string; query: string; note?: string }) =>
    request<BookmarkItem>('/bookmarks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteBookmark: (id: number) => request<{ status: string }>(`/bookmarks/${id}`, { method: 'DELETE' }),

  analytics: () => request<AnalyticsResponse>('/analytics'),

  getSettings: () => request<SettingsResponse>('/settings'),

  updateSettings: (payload: Record<string, unknown>) =>
    request<SettingsResponse>('/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
