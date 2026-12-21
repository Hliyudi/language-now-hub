import { api } from './api';

export interface User {
  uid: string;
  email: string;
  displayName: string;
  role: 'teacher' | 'student' | 'admin';
  disabled?: boolean;
  phone?: string;
  assignedTeacherId?: string | null;
  language?: string;   // legacy — single language, before the multi-select; see languages
  languages?: string[]; // student: language(s) learning; teacher: language(s) taught
}

export const usersService = {
  getMe: () =>
    api.get<User>('/users/me').then((r) => r.data),

  updateMe: (body: { displayName?: string; phone?: string }) =>
    api.patch<User>('/users/me', body).then((r) => r.data),

  getMyTeacher: () =>
    api.get<{ uid: string; displayName: string } | null>('/users/me/teacher').then((r) => r.data),

  // Admin
  getAll: (role?: string) =>
    api.get<User[]>('/users', { params: { role } }).then((r) => r.data),

  getById: (uid: string) =>
    api.get<User>(`/users/${uid}`).then((r) => r.data),

  setDisabled: (uid: string, disabled: boolean) =>
    api.patch<User>(`/users/${uid}/status`, { disabled }).then(r => r.data),

  setRole: (uid: string, role: string) =>
    api.patch(`/users/${uid}/role`, { role }),

  assignTeacher: (studentUid: string, teacherUid: string | null) =>
    api.patch(`/users/${studentUid}/assign-teacher`, { teacherUid }),

  adminCreate: (body: {
    displayName: string;
    email: string;
    password: string;
    role: 'teacher' | 'student' | 'admin';
    phone?: string;
    languages?: string[];
  }) =>
    api.post<User & { emailSent: boolean }>('/users/admin-create', body).then(r => r.data),

  // Admin — reset any user's password; the new one is also emailed by the backend
  // when SMTP is configured, and returned here as a one-time backup for the admin.
  resetPassword: (uid: string) =>
    api.post<{ uid: string; newPassword: string; emailSent: boolean }>(`/users/${uid}/reset-password`).then(r => r.data),

  // Admin — edit any user's displayName/phone/languages (e.g. Teacher Info / Student Details)
  adminUpdate: (uid: string, body: { displayName?: string; phone?: string; languages?: string[] }) =>
    api.patch<User>(`/users/${uid}`, body).then(r => r.data),
};
