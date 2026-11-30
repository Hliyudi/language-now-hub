import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

type RetriableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 10_000,
});

// Attach token from localStorage on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('idToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Normalize errors so components always get { message: string }
api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<{ message: string | string[] }>) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined;
    const requestUrl = originalRequest?.url ?? '';
    const isAuthRequest = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/refresh');

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthRequest) {
      originalRequest._retry = true;
      // Try silent token refresh
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        try {
          const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken });
          localStorage.setItem('idToken', data.idToken);
          localStorage.setItem('refreshToken', data.refreshToken);
          // Retry original request
          originalRequest.headers.Authorization = `Bearer ${data.idToken}`;
          return api.request(originalRequest);
        } catch {
          clearSession();
          window.location.href = '/platform/login';
        }
      } else {
        clearSession();
        window.location.href = '/platform/login';
      }
    }
    if (error.response?.status === 401 && !isAuthRequest && originalRequest?._retry) {
      clearSession();
      window.location.href = '/platform/login';
    }
    const msg = error.response?.data?.message;
    return Promise.reject(new Error(Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Error inesperado')));
  },
);

export function clearSession() {
  localStorage.removeItem('idToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
}
