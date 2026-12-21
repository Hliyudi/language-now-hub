import { useState } from "react";
import { Video, MapPin, CheckCircle2, Clock, XCircle, RefreshCw, X, Loader2, ExternalLink } from "lucide-react";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { bookingsService, Booking, BookingStatus } from "@/services/bookings.service";

// Same window the backend uses for a full credit refund on cancel (CANCEL_REFUND_HOURS
// on the backend) — below this, cancelling isn't offered here at all.
const CANCEL_CUTOFF_HOURS = 24;

const HOUR_LABELS = ["6:00","7:00","8:00","9:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00","21:00","22:00","23:00"];
const DAY_NAMES   = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

// weekStart is a plain "YYYY-MM-DD" string. Parsing it with `new Date(str)` treats it as UTC
// midnight, which in any timezone behind UTC (e.g. Mexico City, GMT-6) rolls back to the
// previous local calendar day. Parse the parts manually so the Date is built in local time.
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatBookingDate(b: Booking): string {
  const d = parseLocalDate(b.weekStart);
  d.setDate(d.getDate() + b.dayIndex);
  return `${DAY_NAMES[b.dayIndex]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · ${HOUR_LABELS[b.hourIndex]}`;
}

function hoursUntil(b: Booking): number {
  const d = parseLocalDate(b.weekStart);
  d.setDate(d.getDate() + b.dayIndex);
  d.setHours(6 + b.hourIndex, 0, 0, 0);
  return (d.getTime() - Date.now()) / 3_600_000;
}

const statusConfig: Record<BookingStatus, { label: string; color: string; icon: React.ElementType }> = {
  confirmed:      { label: "Confirmed",       color: "bg-emerald-50 text-emerald-700 border-emerald-200",  icon: CheckCircle2 },
  pending_teacher:{ label: "Finding Teacher", color: "bg-amber-50 text-amber-700 border-amber-200",        icon: Clock },
  completed:      { label: "Completed",       color: "bg-muted text-muted-foreground border-border",       icon: CheckCircle2 },
  cancelled:      { label: "Cancelled",       color: "bg-red-50 text-red-700 border-red-200",              icon: XCircle },
  rescheduled:    { label: "Rescheduled",     color: "bg-blue-50 text-blue-700 border-blue-200",           icon: RefreshCw },
};

type TabFilter = "upcoming" | "past";

const StudentBookings = () => {
  const bookingsApi = useApi(() => bookingsService.getMyBookings());

  const [tab, setTab]               = useState<TabFilter>("upcoming");
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelScope, setCancelScope] = useState<"single" | "series">("single");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const allBookings = bookingsApi.data ?? [];
  const upcoming = allBookings.filter(b => b.status === "confirmed" || b.status === "pending_teacher" || (b.status === "rescheduled" && hoursUntil(b) >= 0));
  const past     = allBookings.filter(b => b.status === "completed" || b.status === "cancelled" || (b.status === "rescheduled" && hoursUntil(b) < 0));
  const displayed = tab === "upcoming" ? upcoming : past;

  const canCancel = (b: Booking) =>
    (b.status === "confirmed" || b.status === "pending_teacher" || b.status === "rescheduled") && hoursUntil(b) >= CANCEL_CUTOFF_HOURS;

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await bookingsService.cancel(cancelTarget.id, cancelReason || undefined, cancelTarget.seriesId ? cancelScope : undefined);
      bookingsApi.refetch();
      setCancelTarget(null);
      setCancelReason("");
      setCancelScope("single");
    } catch (e) {
      setCancelError(e instanceof Error ? e.message : "Failed to cancel. Please try again.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <PlatformLayout role="student">
      <div className="space-y-5 w-full">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">My Bookings</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Manage your scheduled and past classes.</p>
        </div>

        {/* Tabs */}
        <div className="flex bg-muted rounded-lg p-0.5 w-fit gap-0.5">
          {(["upcoming", "past"] as TabFilter[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "px-5 py-1.5 rounded-md text-sm font-medium transition-all capitalize",
                tab === t ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t} <span className="ml-1 text-xs text-muted-foreground">
                ({t === "upcoming" ? upcoming.length : past.length})
              </span>
            </button>
          ))}
        </div>

        {/* Bookings list */}
        {bookingsApi.loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={24} className="animate-spin text-muted-foreground" />
          </div>
        ) : displayed.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <p className="text-sm">No {tab} classes found.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayed.map((b) => {
              const sc = statusConfig[b.status];
              return (
                <div key={b.id} className="bg-card rounded-xl border border-border p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    b.type === "virtual" ? "bg-blue-50" : "bg-emerald-50"
                  }`}>
                    {b.type === "virtual"
                      ? <Video size={20} className="text-blue-600" />
                      : <MapPin size={20} className="text-emerald-600" />
                    }
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">{formatBookingDate(b)}</p>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${sc.color}`}>
                        <sc.icon size={11} />{sc.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-xs text-muted-foreground capitalize">{b.type} · {b.mode}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(b.status === "confirmed" || b.status === "rescheduled") && b.type === "virtual" && b.meetingLink && (
                      <a
                        href={b.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        <ExternalLink size={13} /> Join class
                      </a>
                    )}
                    {canCancel(b) && (
                      <button
                        onClick={() => { setCancelTarget(b); setCancelScope("single"); }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <XCircle size={13} /> Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      {cancelTarget && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">Cancel Class</h2>
              <button onClick={() => { setCancelTarget(null); setCancelError(null); setCancelReason(""); setCancelScope("single"); }}>
                <X size={18} className="text-muted-foreground" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-muted/50">
              <p className="text-sm font-semibold text-foreground">{formatBookingDate(cancelTarget)}</p>
              <p className="text-xs text-muted-foreground capitalize">{cancelTarget.type} · {cancelTarget.mode}</p>
            </div>

            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-100">
              <CheckCircle2 size={14} className="text-emerald-600 mt-0.5 shrink-0" />
              <p className="text-xs text-emerald-700">More than 24 hours away — you'll get a full credit refund.</p>
            </div>
            {cancelTarget.seriesId && (
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">This class repeats weekly</label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: "single" as const, label: "Just this class" },
                    { value: "series" as const, label: "This and all future classes" },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCancelScope(opt.value)}
                      className={cn(
                        "py-2 px-2 rounded-lg border text-xs font-medium transition-colors",
                        cancelScope === opt.value ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-primary/30 hover:bg-primary/5"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {cancelError && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{cancelError}</p>
            )}
            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">Reason (optional)</label>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                rows={2}
                placeholder="Why are you cancelling?"
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setCancelTarget(null); setCancelError(null); setCancelReason(""); }}
                disabled={cancelling}
                className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
              >
                Keep Class
              </button>
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                {cancelling ? <><Loader2 size={14} className="animate-spin" /> Cancelling...</> : "Cancel Class"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PlatformLayout>
  );
};

export default StudentBookings;
