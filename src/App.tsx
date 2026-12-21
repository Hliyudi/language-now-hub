import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/platform/ProtectedRoute";

const Index    = lazy(() => import("./pages/Index.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

// Platform pages
const PlatformLogin       = lazy(() => import("./pages/platform/Login.tsx"));
const TeacherDashboard    = lazy(() => import("./pages/platform/teacher/TeacherDashboard.tsx"));
const TeacherAvailability = lazy(() => import("./pages/platform/teacher/TeacherAvailability.tsx"));
const StudentDashboard    = lazy(() => import("./pages/platform/student/StudentDashboard.tsx"));
const StudentCalendar     = lazy(() => import("./pages/platform/student/StudentCalendar.tsx"));
const StudentBookings     = lazy(() => import("./pages/platform/student/StudentBookings.tsx"));
const AdminDashboard      = lazy(() => import("./pages/platform/admin/AdminDashboard.tsx"));
const AdminTeachers       = lazy(() => import("./pages/platform/admin/AdminTeachers.tsx"));
const AdminStudents       = lazy(() => import("./pages/platform/admin/AdminStudents.tsx"));
const AdminPayroll        = lazy(() => import("./pages/platform/admin/AdminPayroll.tsx"));

const QueryClientProvider = lazy(() =>
  import("@tanstack/react-query").then((m) => ({
    default: ({ children }: { children: React.ReactNode }) => {
      const client = new m.QueryClient();
      return <m.QueryClientProvider client={client}>{children}</m.QueryClientProvider>;
    },
  }))
);

const DeferredProviders = lazy(() =>
  Promise.all([
    import("@/components/ui/sonner"),
    import("@/components/ui/toaster"),
    import("@/components/ui/tooltip"),
  ]).then(([sonnerMod, toasterMod, tooltipMod]) => ({
    default: ({ children }: { children: React.ReactNode }) => (
      <tooltipMod.TooltipProvider>
        <toasterMod.Toaster />
        <sonnerMod.Toaster />
        {children}
      </tooltipMod.TooltipProvider>
    ),
  }))
);

const wrap = (el: React.ReactNode) => <Suspense fallback={null}>{el}</Suspense>;

const App = () => (
  <LanguageProvider>
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={null}>
          <QueryClientProvider>
            <DeferredProviders>
              <Routes>
                <Route path="/" element={wrap(<Index />)} />

                {/* Public */}
                <Route path="/platform/login" element={wrap(<PlatformLogin />)} />

                {/* Teacher */}
                <Route path="/platform/teacher" element={wrap(
                  <ProtectedRoute role="teacher"><TeacherDashboard /></ProtectedRoute>
                )} />
                <Route path="/platform/teacher/availability" element={wrap(
                  <ProtectedRoute role="teacher"><TeacherAvailability /></ProtectedRoute>
                )} />

                {/* Student */}
                <Route path="/platform/student" element={wrap(
                  <ProtectedRoute role="student"><StudentDashboard /></ProtectedRoute>
                )} />
                <Route path="/platform/student/calendar" element={wrap(
                  <ProtectedRoute role="student"><StudentCalendar /></ProtectedRoute>
                )} />
                <Route path="/platform/student/bookings" element={wrap(
                  <ProtectedRoute role="student"><StudentBookings /></ProtectedRoute>
                )} />

                {/* Admin */}
                <Route path="/platform/admin" element={wrap(
                  <ProtectedRoute role="admin"><AdminDashboard /></ProtectedRoute>
                )} />
                <Route path="/platform/admin/teachers" element={wrap(
                  <ProtectedRoute role="admin"><AdminTeachers /></ProtectedRoute>
                )} />
                <Route path="/platform/admin/students" element={wrap(
                  <ProtectedRoute role="admin"><AdminStudents /></ProtectedRoute>
                )} />
                <Route path="/platform/admin/payroll" element={wrap(
                  <ProtectedRoute role="admin"><AdminPayroll /></ProtectedRoute>
                )} />

                <Route path="*" element={wrap(<NotFound />)} />
              </Routes>
            </DeferredProviders>
          </QueryClientProvider>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  </LanguageProvider>
);

export default App;
