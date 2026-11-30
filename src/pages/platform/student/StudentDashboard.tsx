import { CalendarDays, Video, MapPin, CreditCard, Clock, BookOpen, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { creditsService } from "@/services/credits.service";
import { bookingsService } from "@/services/bookings.service";
import { useAuth } from "@/contexts/AuthContext";
import { timestampToDate } from "@/lib/utils";

const HOUR_LABELS = ["6:00","7:00","8:00","9:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00","21:00","22:00","23:00"];
const DAY_NAMES   = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

// weekStart is a plain "YYYY-MM-DD" string. Parsing it with `new Date(str)` treats it as UTC
// midnight, which in any timezone behind UTC (e.g. Mexico City, GMT-6) rolls back to the
// previous local calendar day. Parse the parts manually so the Date is built in local time.
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatBookingDate(b: { weekStart: string; dayIndex: number; hourIndex: number }) {
  const d = parseLocalDate(b.weekStart);
  d.setDate(d.getDate() + b.dayIndex);
  return `${DAY_NAMES[b.dayIndex]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} · ${HOUR_LABELS[b.hourIndex]}`;
}

function bookingDateTime(b: { weekStart: string; dayIndex: number; hourIndex: number }): Date {
  const d = parseLocalDate(b.weekStart);
  d.setDate(d.getDate() + b.dayIndex);
  d.setHours(6 + b.hourIndex, 0, 0, 0);
  return d;
}

const StudentDashboard = () => {
  const { user } = useAuth();
  const wallet   = useApi(() => creditsService.getMyWallet());
  const history  = useApi(() => creditsService.getMyHistory());
  const bookings = useApi(() => bookingsService.getMyBookings());

  const upcoming = (bookings.data?.filter(b => b.status === 'confirmed' || b.status === 'pending_teacher' || b.status === 'rescheduled') ?? [])
    .sort((a, b) => bookingDateTime(a).getTime() - bookingDateTime(b).getTime());
  const balance   = wallet.data?.balance ?? 0;
  const total     = wallet.data?.totalPurchased ?? 25;
  const used      = total - balance;

  return (
    <PlatformLayout role="student">
      <div className="space-y-6 w-full">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Welcome back, {user?.displayName?.split(" ")[0] ?? "there"}!
          </h1>
          {wallet.loading
            ? <p className="text-muted-foreground mt-1">Loading your credits...</p>
            : <p className="text-muted-foreground mt-1">You have <span className="font-semibold text-foreground">{balance} classes</span> remaining in your plan.</p>
          }
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {/* Credits Wallet */}
          <div className="md:col-span-1">
            <div className="bg-primary rounded-2xl p-5 text-primary-foreground h-full flex flex-col justify-between min-h-[200px]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard size={18} className="opacity-80" />
                  <span className="text-sm font-medium opacity-80">Credits Wallet</span>
                </div>
                <span className="text-xs opacity-60 bg-white/10 px-2 py-0.5 rounded-full">Active Plan</span>
              </div>

              {wallet.loading ? (
                <Loader2 size={28} className="animate-spin opacity-60 mx-auto" />
              ) : (
                <div>
                  <div className="text-5xl font-extrabold mb-1">{balance}</div>
                  <p className="text-sm opacity-75">of {total} credits remaining</p>
                </div>
              )}

              <div>
                <div className="flex justify-between text-xs opacity-70 mb-1.5">
                  <span>{used} used</span>
                  <span>{balance} left</span>
                </div>
                <div className="w-full bg-white/20 rounded-full h-2">
                  <div
                    className="bg-accent h-2 rounded-full transition-all"
                    style={{ width: `${total > 0 ? (balance / total) * 100 : 0}%` }}
                  />
                </div>
              </div>

              <Link
                to="/platform/student/calendar"
                className="inline-flex items-center gap-2 mt-3 px-4 py-2 bg-white/15 hover:bg-white/25 transition-colors rounded-lg text-sm font-semibold self-start"
              >
                Book a class <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          {/* Upcoming classes */}
          <div className="md:col-span-2 bg-card rounded-xl border border-border">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h2 className="font-semibold text-foreground">Upcoming Classes</h2>
              <Link to="/platform/student/bookings" className="text-xs text-primary hover:underline font-medium">
                View all →
              </Link>
            </div>

            {bookings.loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 size={24} className="animate-spin text-muted-foreground" />
              </div>
            ) : upcoming.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2">
                <CalendarDays size={32} className="opacity-30" />
                <p className="text-sm">No upcoming classes</p>
              </div>
            ) : (
              <div className="divide-y divide-border max-h-36 overflow-y-auto">
                {upcoming.map((b) => (
                  <div key={b.id} className="px-5 py-3.5 flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      b.type === "virtual" ? "bg-blue-50" : "bg-emerald-50"
                    }`}>
                      {b.type === "virtual"
                        ? <Video size={18} className="text-blue-600" />
                        : <MapPin size={18} className="text-emerald-600" />
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground">{formatBookingDate(b)}</p>
                      <p className="text-xs text-muted-foreground capitalize">{b.type} · {b.mode}</p>
                    </div>
                    <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                  </div>
                ))}
              </div>
            )}

            <div className="px-5 py-3 border-t border-border">
              <Link
                to="/platform/student/calendar"
                className="flex items-center justify-center gap-2 py-2 rounded-lg border-2 border-dashed border-border hover:border-primary/40 hover:bg-primary/5 text-sm text-muted-foreground hover:text-primary transition-all"
              >
                <CalendarDays size={15} /> Book another class
              </Link>
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div className="grid sm:grid-cols-2 gap-4">
          <Link to="/platform/student/calendar" className="bg-card rounded-xl border border-border p-5 hover:shadow-md hover:border-primary/30 transition-all flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <CalendarDays size={22} className="text-primary" />
            </div>
            <div>
              <p className="font-semibold text-foreground">Book a Class</p>
              <p className="text-sm text-muted-foreground mt-0.5">Browse available slots — fixed or flexible</p>
            </div>
            <ArrowRight size={16} className="text-muted-foreground ml-auto mt-1 shrink-0" />
          </Link>

          <Link to="/platform/student/bookings" className="bg-card rounded-xl border border-border p-5 hover:shadow-md hover:border-primary/30 transition-all flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <BookOpen size={22} className="text-primary" />
            </div>
            <div>
              <p className="font-semibold text-foreground">My Bookings</p>
              <p className="text-sm text-muted-foreground mt-0.5">View, reschedule or cancel your classes</p>
            </div>
            <ArrowRight size={16} className="text-muted-foreground ml-auto mt-1 shrink-0" />
          </Link>
        </div>

        {/* Credit activity */}
        <div className="bg-card rounded-xl border border-border">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-foreground">Credit Activity</h2>
          </div>
          {history.loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin text-muted-foreground" />
            </div>
          ) : (history.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No activity yet</p>
          ) : (
            <div className="divide-y divide-border">
              {history.data!.slice(0, 6).map((tx) => (
                <div key={tx.id} className="px-5 py-3 flex items-center gap-4">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    tx.type === 'credit' ? "bg-emerald-50" : "bg-muted"
                  }`}>
                    {tx.type === 'credit'
                      ? <CheckCircle2 size={15} className="text-emerald-600" />
                      : <Clock size={15} className="text-muted-foreground" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{tx.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {timestampToDate(tx.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </p>
                  </div>
                  <span className={`text-sm font-bold shrink-0 ${tx.type === 'credit' ? "text-emerald-600" : "text-muted-foreground"}`}>
                    {tx.type === 'credit' ? `+${tx.amount}` : `-${tx.amount}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PlatformLayout>
  );
};

export default StudentDashboard;
