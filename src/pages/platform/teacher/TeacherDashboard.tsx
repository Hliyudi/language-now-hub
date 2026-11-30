import { useMemo } from "react";
import { CalendarDays, Clock, Video, MapPin, CheckCircle2, AlertCircle, TrendingUp, ArrowUpRight, Loader2 } from "lucide-react";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { availabilityService, AvailabilitySlot } from "@/services/availability.service";
import { bookingsService } from "@/services/bookings.service";
import { useAuth } from "@/contexts/AuthContext";

const HOUR_LABELS = ["6:00","7:00","8:00","9:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00","21:00","22:00","23:00"];
const DAY_NAMES   = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

// weekStart is a plain "YYYY-MM-DD" string. Parsing it with `new Date(str)` treats it as UTC
// midnight, which in any timezone behind UTC (e.g. Mexico City, GMT-6) rolls back to the
// previous local calendar day — shifting every slot a day earlier. Parse the parts manually
// so the Date is built in local time instead.
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function slotDate(s: AvailabilitySlot): Date {
  const d = parseLocalDate(s.weekStart);
  d.setDate(d.getDate() + s.dayIndex);
  d.setHours(0, 0, 0, 0);
  return d;
}

function slotDateTime(s: AvailabilitySlot): Date {
  const d = parseLocalDate(s.weekStart);
  d.setDate(d.getDate() + s.dayIndex);
  d.setHours(6 + s.hourIndex, 0, 0, 0);
  return d;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatSlotDate(s: AvailabilitySlot): string {
  const d = slotDate(s);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const label = d.getTime() === today.getTime() ? "Today"
    : d.getTime() === tomorrow.getTime() ? "Tomorrow"
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${label} · ${HOUR_LABELS[s.hourIndex]}`;
}

function getMondayOf(date: Date): Date {
  const d = new Date(date); d.setHours(0,0,0,0);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d;
}

const TeacherDashboard = () => {
  const { user } = useAuth();
  // All of the teacher's own availability slots, across every week — used as the source of
  // truth for "classes" (a slot marked Virtual/In-Person is a scheduled class, booked or not).
  const slotsApi = useApi(() => availabilityService.getAllMySlots());
  const studentsApi = useApi(() => bookingsService.getMyStudents());
  const studentNameById = useMemo(() => {
    const map = new Map<string, string>();
    (studentsApi.data ?? []).forEach((student) => map.set(student.uid, student.displayName));
    return map;
  }, [studentsApi.data]);

  const now = new Date();
  const monthYear = monthKey(now);
  const monday = getMondayOf(now);

  const allSlots = slotsApi.data ?? [];
  const classSlots = allSlots.filter(s => s.type === "virtual" || s.type === "in-person");

  const thisMonthSlots = classSlots.filter(s => monthKey(slotDate(s)) === monthYear);
  const totalMonthClasses = thisMonthSlots.length;
  const virtualCount = thisMonthSlots.filter(s => s.type === "virtual").length;
  const inPersonCount = thisMonthSlots.filter(s => s.type === "in-person").length;

  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);

  // Only today's remaining classes — not the whole future.
  const upcoming = classSlots
    .filter(s => slotDate(s).getTime() === today.getTime() && slotDateTime(s).getTime() >= Date.now())
    .sort((a, b) => slotDateTime(a).getTime() - slotDateTime(b).getTime());

  const weekCounts = DAY_NAMES.map((day, di) => {
    const dayDate = new Date(monday);
    dayDate.setDate(dayDate.getDate() + di);
    const classes = classSlots.filter(s => slotDate(s).getTime() === dayDate.getTime()).length;
    return { day, classes };
  });
  const weekMax  = Math.max(...weekCounts.map(d => d.classes), 1);
  const weekData = weekCounts.map(d => ({ ...d, max: weekMax }));

  const firstName = user?.displayName?.split(" ")[0] ?? user?.email?.split("@")[0] ?? "there";

  const stats = [
    { label: "Classes This Month", value: slotsApi.loading ? "—" : String(totalMonthClasses), sub: "scheduled",    icon: CalendarDays, color: "text-primary",     bg: "bg-primary/10",  trend: true },
    { label: "Virtual Classes",    value: slotsApi.loading ? "—" : String(virtualCount),       sub: "this month",  icon: Video,        color: "text-blue-600",    bg: "bg-blue-50",     trend: true },
    { label: "In-Person Classes",  value: slotsApi.loading ? "—" : String(inPersonCount),      sub: "this month",  icon: MapPin,       color: "text-emerald-600", bg: "bg-emerald-50",  trend: false },
    { label: "Hours Taught",       value: slotsApi.loading ? "—" : `${totalMonthClasses}h`,    sub: "1h per class", icon: Clock,       color: "text-amber-600",   bg: "bg-amber-50",    trend: true },
  ];

  return (
    <PlatformLayout role="teacher">
      <div className="space-y-6 w-full">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Good morning, {firstName}!</h1>
            <p className="text-muted-foreground mt-1 text-base">
              {slotsApi.loading ? "Loading your classes..." : (
                <>You have <span className="font-semibold text-foreground">{classSlots.filter(s => slotDate(s).getTime() === today.getTime()).length} classes</span> today</>
              )}
            </p>
          </div>
          <Link
            to="/platform/teacher/availability"
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
          >
            <CalendarDays size={16} /> Manage Availability
          </Link>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-card rounded-2xl border border-border p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className={`w-11 h-11 rounded-xl ${s.bg} flex items-center justify-center`}>
                  <s.icon size={22} className={s.color} />
                </div>
                {s.trend && (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                    <ArrowUpRight size={11} /> up
                  </span>
                )}
              </div>
              <div>
                <p className="text-3xl font-extrabold text-foreground tracking-tight">{s.value}</p>
                <p className="text-sm text-muted-foreground mt-0.5">{s.label}</p>
                <p className="text-xs text-muted-foreground/60 mt-1">{s.sub}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid xl:grid-cols-3 gap-5">
          {/* Upcoming classes */}
          <div className="xl:col-span-2 bg-card rounded-2xl border border-border flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div>
                <h2 className="font-bold text-foreground">Upcoming Classes</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {slotsApi.loading ? "Loading..." : `${upcoming.length} scheduled`}
                </p>
              </div>
              <Link to="/platform/teacher/availability" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                See calendar <ArrowUpRight size={12} />
              </Link>
            </div>
            {slotsApi.loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={24} className="animate-spin text-muted-foreground" />
              </div>
            ) : upcoming.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <CalendarDays size={32} className="opacity-30 mb-2" />
                <p className="text-sm">No upcoming classes</p>
              </div>
            ) : (
              <div className="divide-y divide-border flex-1 max-h-[520px] overflow-y-auto">
                {upcoming.map((s) => {
                  const isBooked = s.status === "booked" && !!s.bookedBy;
                  const studentName = isBooked ? (studentNameById.get(s.bookedBy!) ?? "Booked student") : null;
                  return (
                    <div key={s.id} className="px-6 py-4 flex items-center gap-4 hover:bg-muted/30 transition-colors">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isBooked ? "bg-primary/10" : "bg-muted"}`}>
                        {isBooked ? (
                          <span className="text-primary font-bold text-sm">
                            {studentName!.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                          </span>
                        ) : (
                          <CalendarDays size={16} className="text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold truncate ${isBooked ? "text-foreground" : "text-muted-foreground"}`}>
                          {isBooked ? studentName : "Open slot — no student yet"}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">{formatSlotDate(s)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                          s.type === "virtual" ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"
                        }`}>
                          {s.type === "virtual" ? <Video size={11} /> : <MapPin size={11} />}
                          {s.type === "virtual" ? "Virtual" : "In-Person"}
                        </span>
                        {isBooked
                          ? <CheckCircle2 size={17} className="text-emerald-500" />
                          : <AlertCircle size={17} className="text-amber-500" />
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right column */}
          <div className="flex flex-col gap-4">
            {/* This week */}
            <div className="bg-card rounded-2xl border border-border p-5 flex-1">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="font-bold text-foreground">This Week</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Classes per day</p>
                </div>
                <TrendingUp size={18} className="text-primary" />
              </div>
              <div className="space-y-3">
                {weekData.map((d) => (
                  <div key={d.day} className="flex items-center gap-3">
                    <span className="text-xs font-medium text-muted-foreground w-7 shrink-0">{d.day}</span>
                    <div className="flex-1 bg-muted rounded-full h-2.5">
                      <div
                        className={`h-2.5 rounded-full transition-all ${d.classes > 0 ? "bg-primary" : ""}`}
                        style={{ width: `${Math.min((d.classes / d.max) * 100, 100)}%` }}
                      />
                    </div>
                    <span className={`text-xs font-bold w-6 text-right ${d.classes === 0 ? "text-muted-foreground/40" : "text-foreground"}`}>
                      {d.classes}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-5 pt-4 border-t border-border flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Week total</span>
                <span className="text-lg font-extrabold text-primary">
                  {weekData.reduce((s, d) => s + d.classes, 0)} classes
                </span>
              </div>
            </div>

            {/* Quick action */}
            <Link
              to="/platform/teacher/availability"
              className="bg-primary rounded-2xl p-5 text-primary-foreground hover:opacity-95 transition-opacity group"
            >
              <CalendarDays size={24} className="mb-3 opacity-80" />
              <p className="font-bold text-base">Set Availability</p>
              <p className="text-sm opacity-70 mt-1">Add or block time slots for this week</p>
              <div className="flex items-center gap-1 mt-3 text-sm font-semibold">
                Open calendar <ArrowUpRight size={14} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
            </Link>

            {/* Policy */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <div className="flex gap-2.5">
                <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-700">Modification Policy</p>
                  <p className="text-xs text-amber-600 mt-1 leading-relaxed">
                    Classes can only be <strong>cancelled once a week</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PlatformLayout>
  );
};

export default TeacherDashboard;
