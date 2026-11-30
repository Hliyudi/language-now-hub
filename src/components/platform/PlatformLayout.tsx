import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  LayoutDashboard, CalendarDays, BookOpen, Users, DollarSign,
  ClipboardList, LogOut, Menu, X, ChevronRight, Bell
} from "lucide-react";
import logo from "@/assets/logo.png";
import { cn } from "@/lib/utils";

type Role = "teacher" | "student" | "admin";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
}

const navByRole: Record<Role, NavItem[]> = {
  teacher: [
    { label: "Dashboard", href: "/platform/teacher", icon: LayoutDashboard },
    { label: "My Availability", href: "/platform/teacher/availability", icon: CalendarDays },
  ],
  student: [
    { label: "Dashboard", href: "/platform/student", icon: LayoutDashboard },
    { label: "Book Classes", href: "/platform/student/calendar", icon: CalendarDays },
    { label: "My Bookings", href: "/platform/student/bookings", icon: BookOpen },
  ],
  admin: [
    { label: "Dashboard", href: "/platform/admin", icon: LayoutDashboard },
    { label: "Teachers", href: "/platform/admin/teachers", icon: CalendarDays },
    { label: "Students & Credits", href: "/platform/admin/students", icon: Users },
    { label: "Payroll", href: "/platform/admin/payroll", icon: DollarSign },
  ],
};

const roleBadge: Record<Role, { label: string; color: string }> = {
  teacher: { label: "Teacher", color: "bg-blue-100 text-blue-700" },
  student: { label: "Student", color: "bg-emerald-100 text-emerald-700" },
  admin: { label: "Admin", color: "bg-amber-100 text-amber-700" },
};

interface PlatformLayoutProps {
  children: React.ReactNode;
  role: Role;
  userName?: string;
}

const PlatformLayout = ({ children, role, userName }: PlatformLayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { user, logout } = useAuth();
  const navItems = navByRole[role];
  const badge = roleBadge[role];
  const displayName = userName ?? user?.displayName ?? user?.email ?? "User";

  const initials = displayName.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);

  const SidebarContent = () => (
    <div className="flex h-full min-h-0 flex-col">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-border">
        <Link to="/" className="block">
          <img src={logo} alt="LanguageNow!" className="h-16 w-auto" />
        </Link>
      </div>

      {/* Role badge */}
      <div className="px-5 py-4 border-b border-border">
        <span className={cn("inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold", badge.color)}>
          {badge.label}
        </span>
      </div>

      {/* Nav */}
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const active = location.pathname === item.href;
          return (
            <Link
              key={item.href}
              to={item.href}
              onClick={() => setSidebarOpen(false)}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <item.icon size={18} />
              {item.label}
              {active && <ChevronRight size={14} className="ml-auto opacity-70" />}
            </Link>
          );
        })}
      </nav>

      {/* User info + logout */}
      <div className="shrink-0 px-4 py-4 border-t border-border space-y-2">
        <div className="flex items-center gap-3 px-2">
          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <span className="text-primary font-bold text-sm">{initials}</span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{displayName}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-colors"
        >
          <LogOut size={16} />
          Log out
        </button>
      </div>
    </div>
  );

  return (
    <div className="h-screen bg-background flex overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden h-screen md:flex md:flex-col w-64 shrink-0 border-r border-border bg-card">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-50 flex h-screen w-64 flex-col bg-card border-r border-border">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main */}
      <div className="flex h-screen min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="h-16 border-b border-border bg-card flex items-center px-4 md:px-8 gap-4 shrink-0">
          <button
            className="md:hidden text-muted-foreground hover:text-foreground"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="flex-1" />
          <button className="relative text-muted-foreground hover:text-foreground transition-colors">
            <Bell size={20} />
            <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary text-primary-foreground text-[10px] font-bold rounded-full flex items-center justify-center">3</span>
          </button>
          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
            <span className="text-primary font-bold text-sm">{initials}</span>
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-destructive hover:bg-destructive/5 border border-border hover:border-destructive/30 rounded-lg px-3 py-2 transition-all"
          >
            <LogOut size={14} />
            <span className="hidden sm:inline">Cerrar sesión</span>
          </button>
        </header>

        {/* Page content — full width, generous padding */}
        <main className="flex-1 overflow-y-auto p-5 md:p-7 lg:p-9">
          {children}
        </main>
      </div>
    </div>
  );
};

export default PlatformLayout;
