import { Users, CalendarDays, CreditCard, TrendingUp, Video, MapPin, AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { usersService } from "@/services/users.service";
import { availabilityService } from "@/services/availability.service";
import { creditsService } from "@/services/credits.service";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

interface TeacherLoadRow {
  uid: string;
  name: string;
  virtual: number;
  inPerson: number;
}

interface AlertItem {
  type: "warning" | "info";
  text: string;
}

const AdminDashboard = () => {
  const now      = new Date();
  const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

  // Student + teacher counts
  const usersApi = useApi(() => usersService.getAll());
  const users    = usersApi.data ?? [];
  const students = users.filter(u => u.role === "student" && !u.disabled);
  const teachers = users.filter(u => u.role === "teacher" && !u.disabled);

  // Teacher load: classes per teacher this month. A "class" is any Virtual/In-Person
  // availability slot, booked or not — same definition as the teacher's own dashboard.
  // One aggregated query on the backend (not one request per teacher) — see
  // AvailabilityService.getMonthlyStats.
  const monthlyStatsApi = useApi(() => availabilityService.getMonthlyStats(monthStr), [monthStr]);
  const teacherLoadApi = useApi<TeacherLoadRow[]>(async () => {
    const ts = await usersService.getAll("teacher");
    const byTeacher = monthlyStatsApi.data?.byTeacher ?? [];
    const rows = ts.map((t) => {
      const counts = byTeacher.find(r => r.teacherId === t.uid);
      return { uid: t.uid, name: t.displayName, virtual: counts?.virtual ?? 0, inPerson: counts?.inPerson ?? 0 };
    });
    return rows.sort((a, b) => (b.virtual + b.inPerson) - (a.virtual + a.inPerson));
  }, [monthlyStatsApi.data]);

  // Credits used (debited) and issued (credited) across every student this month — also a
  // single aggregated backend query (collectionGroup over all wallets), not one per student.
  const creditsUsageApi = useApi(() => creditsService.getMonthlyUsage(monthStr), [monthStr]);

  // Alerts: low-credit students. One filtered query for all wallets with balance <= 3
  // (CreditsService.getLowBalanceWallets), joined against the already-loaded users list —
  // no per-student requests.
  const lowBalanceApi = useApi(() => creditsService.getLowBalanceWallets(3));
  const alerts: AlertItem[] = (lowBalanceApi.data ?? []).map((w) => {
    const student = users.find(u => u.uid === w.userId);
    const name = student?.displayName ?? "A student";
    return w.balance === 0
      ? { type: "warning", text: `${name} has no credits — plan expired` }
      : { type: "warning", text: `${name} has ${w.balance} credit${w.balance !== 1 ? "s" : ""} left — plan expiring soon` };
  });
  const alertsLoading = lowBalanceApi.loading || usersApi.loading;

  const teacherRows = teacherLoadApi.data ?? [];
  const classesThisMonth = monthlyStatsApi.data?.totalClasses ?? 0;
  const creditsUsed = creditsUsageApi.data?.used ?? 0;

  // Show "—" (not "0") while loading or if the query errored — a failed aggregation
  // (e.g. a Firestore index still building) should never read as "genuinely zero".
  const stats = [
    { label: "Active Students",    value: usersApi.loading ? "—" : String(students.length), sub: `${teachers.length} teacher${teachers.length !== 1 ? "s" : ""}`, icon: Users,         color: "text-primary",       bg: "bg-primary/10" },
    { label: "Classes This Month", value: (monthlyStatsApi.loading || monthlyStatsApi.error) ? "—" : String(classesThisMonth), sub: monthlyStatsApi.error ? "Failed to load" : monthLabel, icon: CalendarDays, color: "text-blue-600",    bg: "bg-blue-50" },
    { label: "Credits Used",       value: (creditsUsageApi.loading || creditsUsageApi.error) ? "—" : String(creditsUsed), sub: creditsUsageApi.error ? "Failed to load" : monthLabel,   icon: CreditCard,   color: "text-emerald-600", bg: "bg-emerald-50" },
    { label: "Total Teachers",     value: usersApi.loading ? "—" : String(teachers.length), sub: "registered",   icon: TrendingUp,   color: "text-amber-600",   bg: "bg-amber-50" },
  ];

  return (
    <PlatformLayout role="admin">
      <div className="space-y-6 w-full">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Admin Dashboard</h1>
          <p className="text-muted-foreground mt-1 text-sm">Platform overview — {monthLabel}.</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-card rounded-xl border border-border p-4 flex items-start gap-3">
              <div className={`w-10 h-10 rounded-lg ${s.bg} flex items-center justify-center shrink-0`}>
                <s.icon size={20} className={s.color} />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
                <p className="text-[11px] text-muted-foreground/60 mt-0.5">{s.sub}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {/* Teacher load */}
          <div className="md:col-span-2 bg-card rounded-xl border border-border">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h2 className="font-semibold text-foreground">Teacher Load — {monthLabel}</h2>
              <Link to="/platform/admin/teachers" className="text-xs text-primary hover:underline font-medium">
                Manage →
              </Link>
            </div>
            {teacherLoadApi.loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 size={22} className="animate-spin text-muted-foreground" />
              </div>
            ) : teacherRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-1">
                <Users size={28} className="opacity-30" />
                <p className="text-sm">No teachers registered yet.</p>
                <Link to="/platform/admin/teachers" className="text-xs text-primary hover:underline">Add availability →</Link>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {teacherRows.map((t) => {
                  const initials = t.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
                  return (
                    <div key={t.uid} className="px-5 py-3.5 flex items-center gap-4">
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <span className="text-primary font-bold text-xs">{initials}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{t.name}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="inline-flex items-center gap-1 text-xs text-blue-600">
                            <Video size={11} /> {t.virtual}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                            <MapPin size={11} /> {t.inPerson}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-lg font-bold text-foreground">{t.virtual + t.inPerson}</p>
                        <p className="text-xs text-muted-foreground">classes</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Alerts + quick actions */}
          <div className="space-y-4">
            <div className="bg-card rounded-xl border border-border">
              <div className="px-5 py-4 border-b border-border flex items-center gap-2">
                <AlertCircle size={15} className="text-amber-500" />
                <h2 className="font-semibold text-foreground text-sm">Alerts</h2>
              </div>
              {alertsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 size={18} className="animate-spin text-muted-foreground" />
                </div>
              ) : alerts.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">No alerts at this time.</p>
              ) : (
                <div className="divide-y divide-border">
                  {alerts.map((a, i) => (
                    <div key={i} className={`px-5 py-3 flex gap-2 ${a.type === "warning" ? "bg-amber-50/50" : ""}`}>
                      <AlertCircle size={13} className={`mt-0.5 shrink-0 ${a.type === "warning" ? "text-amber-500" : "text-blue-400"}`} />
                      <p className="text-xs text-foreground">{a.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-card rounded-xl border border-border p-4 space-y-2">
              <h2 className="font-semibold text-foreground text-sm mb-3">Quick Actions</h2>
              {[
                { label: "Add student credits",       href: "/platform/admin/students", color: "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100" },
                { label: "Edit teacher availability", href: "/platform/admin/teachers", color: "bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100" },
                { label: "View payroll sheet",        href: "/platform/admin/payroll",  color: "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100" },
              ].map((a) => (
                <Link key={a.href} to={a.href}
                  className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-medium transition-colors ${a.color}`}>
                  {a.label}
                  <ArrowRight size={12} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PlatformLayout>
  );
};

export default AdminDashboard;
