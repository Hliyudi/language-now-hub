import { api } from './api';

// Admin-editable list of languages for the student/teacher language pickers — backed by
// Firestore instead of a hardcoded constant, so a new language can be added without a
// deploy. See src/lib/languages.ts for the static fallback used before this loads.
export const languagesService = {
  list: () => api.get<string[]>('/languages').then((r) => r.data),

  add: (name: string) => api.post<string[]>('/languages', { name }).then((r) => r.data),

  remove: (name: string) => api.delete(`/languages/${encodeURIComponent(name)}`),
};
