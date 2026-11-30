import { api, clearSession } from './api';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  role: 'teacher' | 'student' | 'admin';
}

export interface LoginResponse {
  idToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

export const authService = {
  async login(email: string, password: string): Promise<LoginResponse> {
    const { data } = await api.post<LoginResponse>('/auth/login', { email, password });
    localStorage.setItem('idToken', data.idToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));
    return data;
  },

  logout() {
    clearSession();
  },

  getCurrentUser(): AuthUser | null {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    try { return JSON.parse(raw) as AuthUser; } catch { return null; }
  },

  isAuthenticated(): boolean {
    return !!localStorage.getItem('idToken');
  },
};
