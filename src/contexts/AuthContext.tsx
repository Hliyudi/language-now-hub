import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { authService, AuthUser } from '@/services/auth.service';
import { usersService } from '@/services/users.service';
import { useNavigate } from 'react-router-dom';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]     = useState<AuthUser | null>(() => authService.getCurrentUser());
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;
    // Validate restored sessions, on focus, and periodically while this tab is visible.
    // The API interceptor clears revoked/disabled sessions on a 401 response.
    const checkAccess = () => {
      if (document.visibilityState === 'visible') void usersService.getMe().catch(() => undefined);
    };
    checkAccess();
    const interval = window.setInterval(checkAccess, 60_000);
    window.addEventListener('focus', checkAccess);
    document.addEventListener('visibilitychange', checkAccess);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkAccess);
      document.removeEventListener('visibilitychange', checkAccess);
    };
  }, [user]);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await authService.login(email, password);
      setUser(res.user);
      const dest = res.user.role === 'teacher'
        ? '/platform/teacher'
        : res.user.role === 'admin'
        ? '/platform/admin'
        : '/platform/student';
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  const logout = useCallback(() => {
    authService.logout();
    setUser(null);
    navigate('/platform/login', { replace: true });
  }, [navigate]);

  return (
    <AuthContext.Provider value={{ user, loading, error, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
