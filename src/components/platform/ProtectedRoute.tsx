import { Navigate } from 'react-router-dom';
import { authService } from '@/services/auth.service';

interface Props {
  children: React.ReactNode;
  role?: 'teacher' | 'student' | 'admin';
}

const ProtectedRoute = ({ children, role }: Props) => {
  const user = authService.getCurrentUser();

  if (!user) return <Navigate to="/platform/login" replace />;
  if (role && user.role !== role) return <Navigate to="/platform/login" replace />;

  return <>{children}</>;
};

export default ProtectedRoute;
