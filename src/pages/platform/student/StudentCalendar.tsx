import { isScheduleSlotFinished } from "@/lib/scheduleTime";
import { useState, useMemo, useEffect } from "react";
import { ChevronLeft, ChevronRight, Video, MapPin, CheckCircle2, X, Lock, Loader2, UserCheck, Sunrise, Sun, Moon, CalendarX } from "lucide-react";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { availabilityService, GlobalSlot } from "@/services/availability.service";
import { bookingsService } from "@/services/bookings.service";
import { usersService } from "@/services/users.service";

// Hours shown in the calendar
const HOUR_VALUES = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const HOUR_LABELS = ["6:00", "7:00", "8:00", "9:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"];
const DAY_NAMES  = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const PERIODS: { label: string; icon: React.ElementType; hourIndexes: number[] }[] = [
  { label: "Morning",   icon: Sunrise, hourIndexes: [0, 1, 2, 3, 4, 5] },
  { label: "Afternoon", icon: Sun,     hourIndexes: [6, 7, 8, 9, 10, 11] },
  { label: "Evening",   icon: Moon,    hourIndexes: [12, 13, 14, 15, 16, 17] },
];

type BookingMode = "fixed" | "flexible";
type ClassType   = "virtual" | "in-person";
interface SelectedSlot { day: number; hour: number; type: ClassType }
interface MyBooking { id: string; day: number; hour: number; type: ClassType }

// Same window the backend uses for a full credit refund on cancel (see CANCEL_REFUND_HOURS
// in bookings.service.ts on the backend) — below this, cancelling isn't offered here at all.
const CANCEL_CUTOFF_HOURS = 24;

function slotTypeFrom(types: string[]): "virtual" | "in-person" | "both" {
  const hasV  = types.includes("virtual");
  const hasIP = types.includes("in-person");
  if (hasV && hasIP) return "both";
  if (hasV)  return "virtual";
  return "in-person";
}

/** Returns the Monday of the week containing `date` */
function getMondayOf(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun, 1=Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function hoursUntilCell(colDate: Date, hourIndex: number): number {
  const d = new Date(colDate);
  d.setHours(HOUR_VALUES[hourIndex], 0, 0, 0);
  return (d.getTime() - Date.now()) / 3_600_000;
}

function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${monday.toLocaleDateString("en-US", opts)} – ${sunday.toLocaleDateString("en-US", opts)}, ${sunday.getFullYear()}`;
}

const StudentCalendar = () => {
  const today   = useMemo(() => { const d = new Date(); d.setHours(0,0,0,0); return d; }, []);
  const nowHour = new Date().getHours();

  const [weekOffset,    setWeekOffset]    = useState(0);
  const [filter,        setFilter]        = useState<"all" | "virtual" | "in-person">("all");
  const bookingMode: BookingMode = "fixed"; // you can select multiple slots, same assigned teacher always
  const [selected,      setSelected]      = useState<SelectedSlot[]>([]);
  const [confirming,    setConfirming]    = useState(false);
  const [isRecurring,   setIsRecurring]   = useState(true);
  const [booking,       setBooking]       = useState(false);
  const [bookingError,  setBookingError]  = useState<string | null>(null);
  const [localBooked,   setLocalBooked]   = useState<Set<string>>(new Set());

  const weekStart = useMemo(() => addDays(getMondayOf(today), weekOffset * 7), [today, weekOffset]);
  const colDates  = useMemo(() => DAY_NAMES.map((_, i) => addDays(weekStart, i)), [weekStart]);
  const weekStartStr = weekStart.toISOString().split("T")[0];

  const todayIndexInWeek = colDates.findIndex((d) => d.getTime() === today.getTime());
  const [mobileDay, setMobileDay] = useState(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
  useEffect(() => {
    setMobileDay(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr]);

  // Check if student has an assigned teacher
  const meApi = useApi(() => usersService.getMe());
  const assignedTeacherId = meApi.data?.assignedTeacherId;
  const hasTeacher = !!assignedTeacherId;

  // Teacher's name, shown on the student's own booked classes only
  const teacherApi = useApi(
    () => hasTeacher ? usersService.getMyTeacher() : Promise.resolve(null),
    [hasTeacher],
  );
  const teacherName = teacherApi.data?.displayName ?? null;

  // Global availability for the week (no teacher names, language-matched server-side) —
  // shown regardless of whether the student has an assigned teacher. Booking still tries
  // their assigned teacher first automatically when they have one; this just controls
  // what's visible here, not who ends up teaching the class.
  const availApi = useApi(
    () => availabilityService.getGlobal(weekStartStr),
    [weekStartStr],
  );

  // Fetch the student's own bookings, to mark cells that are already booked by them —
  // once a slot is booked it drops out of the availability feed above, so this is the
  // only way to still show "this is your class" instead of the cell just going blank.
  const myBookingsApi = useApi(() => bookingsService.getMyBookings());
  const [localMine, setLocalMine] = useState<MyBooking[]>([]);

  const myBookingsThisWeek = (myBookingsApi.data ?? []).filter(
    b => b.weekStart === weekStartStr &&
      (b.status === "confirmed" || b.status === "pending_teacher" || b.status === "rescheduled" || b.status === "completed")
  );

  const getMyBooking = (di: number, hi: number): MyBooking | null => {
    const fromApi = myBookingsThisWeek.find(b => b.dayIndex === di && b.hourIndex === hi);
    if (fromApi) return { id: fromApi.id, day: di, hour: hi, type: fromApi.type };
    return localMine.find(s => s.day === di && s.hour === hi) ?? null;
  };

  // Upcoming and ongoing classes can open details; completed classes are read-only.
  const [classModalTarget, setClassModalTarget] = useState<MyBooking | null>(null);
  const [cancelling,   setCancelling]   = useState(false);
  const [cancelError,  setCancelError]  = useState<string | null>(null);

  type ClassStatus = "upcoming" | "in-progress" | "completed";
  const classStatus = (di: number, hi: number): ClassStatus => {
    const cellDate = colDates[di];
    if (cellDate.getTime() > today.getTime()) return "upcoming";
    if (cellDate.getTime() < today.getTime()) return "completed";
    if (HOUR_VALUES[hi] > nowHour) return "upcoming";
    if (HOUR_VALUES[hi] < nowHour) return "completed";
    return "in-progress";
  };

  // Blank out availability while a week fetch is in flight — otherwise the previous
  // week's slots would keep rendering under the new date headers until it resolves.
  // The grid itself never disappears; only its contents momentarily go empty.
  const allSlots: GlobalSlot[] = availApi.loading ? [] : (availApi.data ?? []).filter(
    s => !localBooked.has(`${s.dayIndex}_${s.hourIndex}`)
  );
  const availableSlots: GlobalSlot[] = filter === "all"
    ? allSlots
    : allSlots.filter(s => s.types.includes(filter));

  const isPast = (di: number, hi: number): boolean => {
    const cellDate = colDates[di];
    if (cellDate < today) return true;
    if (cellDate.getTime() === today.getTime()) return HOUR_VALUES[hi] <= nowHour;
    return false;
  };

  const getSlot = (di: number, hi: number) =>
    availableSlots.find(s => s.dayIndex === di && s.hourIndex === hi);

  const isSelected = (di: number, hi: number) =>
    selected.some(s => s.day === di && s.hour === hi);

  const handleCellClick = (di: number, hi: number) => {
    if (isScheduleSlotFinished(colDates[di], hi)) return;
    const mine = getMyBooking(di, hi);
    if (mine) {
      setClassModalTarget(mine);
      return;
    }
    if (isPast(di, hi)) return;
    const slot = getSlot(di, hi);
    if (!slot) return;

    if (isSelected(di, hi)) {
      setSelected(prev => prev.filter(s => !(s.day === di && s.hour === hi)));
    } else {
      // Type comes straight from the slot itself — no separate preference to keep in sync.
      const type: ClassType = slotTypeFrom(slot.types) === "in-person" ? "in-person" : "virtual";
      setSelected(prev => [...prev, { day: di, hour: hi, type }]);
      // Go straight to the confirmation modal — no intermediate floating bar.
      // Cancelling it keeps the selection so more slots can be added.
      setIsRecurring(true);
      setConfirming(true);
    }
  };

  const slotColor = (slot: GlobalSlot, isSel: boolean): string => {
    if (isSel) return "bg-primary text-primary-foreground shadow-sm cursor-pointer";
    const t = slotTypeFrom(slot.types);
    if (t === "virtual")   return "bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 cursor-pointer";
    if (t === "in-person") return "bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 cursor-pointer";
    return "bg-violet-50 border border-violet-200 text-violet-700 hover:bg-violet-100 cursor-pointer";
  };

  const handleConfirm = async () => {
    setBooking(true);
    setBookingError(null);
    try {
      const created = await Promise.all(selected.map(s =>
        bookingsService.create({
          weekStart: weekStartStr,
          dayIndex: s.day,
          hourIndex: s.hour,
          type: s.type,
          mode: bookingMode,
          isRecurring,
        })
      ));
      // Mark booked slots locally — no refetch so the calendar doesn't flicker
      setLocalBooked(prev => {
        const next = new Set(prev);
        selected.forEach(s => next.add(`${s.day}_${s.hour}`));
        return next;
      });
      // Show them immediately as "your class" while the bookings list catches up
      setLocalMine(prev => [
        ...prev,
        ...created.map((c, i) => ({ id: c.id, day: selected[i].day, hour: selected[i].hour, type: selected[i].type })),
      ]);
      myBookingsApi.refetch();
      availApi.refetch();
      setConfirming(false);
      setSelected([]);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : "Error al reservar");
    } finally {
      setBooking(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!classModalTarget || isScheduleSlotFinished(colDates[classModalTarget.day], classModalTarget.hour)) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await bookingsService.cancel(classModalTarget.id);
      setLocalMine(prev => prev.filter(s => s.id !== classModalTarget.id));
      setLocalBooked(prev => {
        const next = new Set(prev);
        next.delete(`${classModalTarget.day}_${classModalTarget.hour}`);
        return next;
      });
      myBookingsApi.refetch();
      availApi.refetch();
      setClassModalTarget(null);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "Error al cancelar");
    } finally {
      setCancelling(false);
    }
  };

  const isCurrentWeek = weekOffset === 0;

  return (
    <PlatformLayout role="student">
      <div className="space-y-4 w-full">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">Book a Class</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Select available time slots. Teacher names are not shown — you'll be matched automatically.
          </p>
        </div>

        {/* Controls row */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Availability filter */}
          <div className="flex bg-muted rounded-lg p-0.5 gap-0.5 ml-auto">
            {(["all", "virtual", "in-person"] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                  filter === f ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f === "all" ? "All" : f === "virtual" ? "Virtual only" : "In-person only"}
              </button>
            ))}
          </div>
        </div>

        {/* No teacher assigned banner — informational only, booking still works below */}
        {!meApi.loading && !hasTeacher && (
          <div className="flex items-start gap-2 p-4 rounded-lg bg-blue-50 border border-blue-200">
            <UserCheck size={16} className="text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-blue-800">No teacher assigned yet</p>
              <p className="text-xs text-blue-700 mt-0.5">
                You can still book below — you'll be automatically matched with an available teacher who teaches your language.
              </p>
            </div>
          </div>
        )}

        {/* Week navigation */}
        <div className="flex items-center justify-between">
          <div className="flex items-center justify-between md:justify-start gap-2 w-full md:w-auto">
            <button
              aria-label="Previous week"
              onClick={() => { if (!isCurrentWeek) { setWeekOffset(o => o - 1); setSelected([]); setLocalBooked(new Set()); setLocalMine([]); } }}
              disabled={isCurrentWeek}
              className={cn(
                "w-8 h-8 shrink-0 flex items-center justify-center rounded-lg border border-border transition-colors",
                isCurrentWeek ? "opacity-30 cursor-not-allowed" : "hover:bg-muted cursor-pointer"
              )}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="flex items-center justify-center gap-1.5 text-sm font-semibold flex-1 md:flex-none md:min-w-[200px] text-center">
              {formatWeekRange(weekStart)}
              {(availApi.loading || availApi.refreshing) && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
            </span>
            <button
              aria-label="Next week"
              onClick={() => { setWeekOffset(o => o + 1); setSelected([]); setLocalBooked(new Set()); setLocalMine([]); }}
              className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* Legend */}
          <div className="hidden md:flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-3 h-3 rounded-sm bg-primary inline-block" />Yours
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-200 inline-block" />Virtual
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-3 h-3 rounded-sm bg-emerald-100 border border-emerald-200 inline-block" />In-Person
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-3 h-3 rounded-sm bg-violet-100 border border-violet-200 inline-block" />Both
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-3 h-3 rounded-sm bg-muted border border-border inline-block" />Past
            </div>
          </div>
        </div>

        {/* Calendar grid — desktop, no max-h, full height */}
        <div className="hidden md:block bg-card rounded-xl border border-border overflow-hidden">
          {/* Day headers */}
          <div className="grid border-b border-border" style={{ gridTemplateColumns: "60px repeat(7, 1fr)" }}>
            <div className="h-14 border-r border-border" />
            {DAY_NAMES.map((day, i) => {
              const colDate  = colDates[i];
              const isToday  = colDate.getTime() === today.getTime();
              const dayPast  = colDate < today;
              return (
                <div
                  key={day}
                  className={cn(
                    "h-14 flex flex-col items-center justify-center border-l border-border",
                    dayPast  && "bg-muted/20",
                    isToday  && "bg-primary/5"
                  )}
                >
                  <span className={cn("text-xs font-bold", isToday ? "text-primary" : dayPast ? "text-muted-foreground/50" : "text-foreground")}>
                    {day}
                  </span>
                  <span className={cn(
                    "text-[11px] mt-0.5",
                    isToday ? "text-primary font-semibold" : "text-muted-foreground"
                  )}>
                    {formatDate(colDate)}
                  </span>
                  {isToday && (
                    <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-primary" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Hour rows */}
          {HOUR_LABELS.map((hourLabel, hi) => (
            <div
              key={hourLabel}
              className="grid border-b border-border last:border-0"
              style={{ gridTemplateColumns: "60px repeat(7, 1fr)" }}
            >
              <div className="flex items-center justify-end pr-3 h-16 border-r border-border">
                <span className="text-[11px] text-muted-foreground font-medium">{hourLabel}</span>
              </div>

              {DAY_NAMES.map((_, di) => {
                const mine        = getMyBooking(di, hi);
                const status      = mine ? classStatus(di, hi) : null;
                const cancellable = mine ? hoursUntilCell(colDates[di], hi) >= CANCEL_CUTOFF_HOURS : false;
                const slot        = getSlot(di, hi);
                const isSel       = isSelected(di, hi);
                const past        = isPast(di, hi);
                const dayPast     = colDates[di] < today;
                const t           = slot ? slotTypeFrom(slot.types) : null;

                return (
                  <div
                    key={di}
                    className={cn(
                      "border-l border-border h-16 flex items-center justify-center p-1.5 transition-colors",
                      (dayPast || past) && !slot && !mine && "bg-muted/10",
                      slot && !past && "hover:bg-muted/20",
                      mine && status !== "completed" && "hover:bg-muted/20",
                      status === "completed" && "cursor-not-allowed bg-muted/20",
                    )}
                    aria-disabled={status === "completed" || (!mine && past)}
                    onClick={() => handleCellClick(di, hi)}
                  >
                    {mine ? (
                      <div className={cn(
                        "relative group w-full h-full rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium select-none",
                        status === "completed" ? "cursor-not-allowed" : "cursor-pointer",
                        status === "completed" ? "bg-muted text-foreground/70 border border-border" :
                        status === "in-progress" ? "bg-emerald-600 text-white" :
                        "bg-primary text-primary-foreground"
                      )}>
                        {status === "in-progress" ? (
                          <span className="relative flex h-3 w-3">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-60" />
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
                          </span>
                        ) : (
                          <CheckCircle2 size={15} />
                        )}
                        <span className="text-[10px] font-semibold leading-none">
                          {status === "in-progress" ? "In progress" : status === "completed" ? "Completed" : "Your class"}
                        </span>
                        <span className="text-[9px] font-medium leading-none opacity-80">
                          {mine.type === "virtual" ? "Virtual" : "In-person"}
                        </span>
                        {cancellable && (
                          <span className="absolute right-1 top-1 opacity-0 group-hover:opacity-100 transition-opacity" title="Cancel class">
                            <X size={11} />
                          </span>
                        )}
                      </div>
                    ) : past && slot ? (
                      <div className="w-full h-full rounded-lg bg-muted/50 border border-border/50 flex items-center justify-center">
                        <Lock size={12} className="text-muted-foreground/40" />
                      </div>
                    ) : slot ? (
                      <div className={cn(
                        "w-full h-full rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-all select-none",
                        slotColor(slot, isSel)
                      )}>
                        {isSel ? (
                          <>
                            <CheckCircle2 size={15} />
                            <span className="text-[10px] font-semibold leading-none">Selected</span>
                          </>
                        ) : (
                          <>
                            {t === "virtual" && (
                              <>
                                <Video size={13} />
                                <span className="text-[10px] font-semibold leading-none">Virtual class</span>
                              </>
                            )}
                            {t === "in-person" && (
                              <>
                                <MapPin size={13} />
                                <span className="text-[10px] font-semibold leading-none">In-person class</span>
                              </>
                            )}
                            {t === "both" && (
                              <>
                                <span className="flex items-center gap-1"><Video size={12} /><MapPin size={12} /></span>
                                <span className="text-[10px] font-semibold leading-none">Virtual + In-person</span>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Calendar — mobile day view */}
        <div className="md:hidden space-y-4">
          <div className="bg-card rounded-xl border border-border p-3">
            <div className="grid grid-cols-7 gap-1">
              {DAY_NAMES.map((day, i) => {
                const colDate    = colDates[i];
                const isToday    = colDate.getTime() === today.getTime();
                const isSelected = i === mobileDay;
                return (
                  <button
                    key={day}
                    onClick={() => setMobileDay(i)}
                    className={cn(
                      "flex flex-col items-center py-2 rounded-lg border transition-colors",
                      isSelected ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted"
                    )}
                  >
                    <span className={cn("text-[11px] font-medium", isSelected ? "text-primary" : "text-muted-foreground")}>
                      {day}
                    </span>
                    <span className={cn("text-sm font-semibold mt-0.5", isSelected ? "text-primary" : "text-foreground")}>
                      {colDate.getDate()}
                    </span>
                    {isToday && <span className="mt-1 w-1 h-1 rounded-full bg-primary" />}
                  </button>
                );
              })}
            </div>
          </div>

          {(() => {
            const dayHasAnySlot = PERIODS.some(p => p.hourIndexes.some(hi => getSlot(mobileDay, hi) || getMyBooking(mobileDay, hi)));
            if (!dayHasAnySlot) {
              return (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground bg-card rounded-xl border border-border">
                  <CalendarX size={28} className="opacity-30 mb-2" />
                  <p className="text-sm">No availability this day</p>
                </div>
              );
            }
            return (
              <div className="space-y-5">
                {PERIODS.map((period) => {
                  const hoursWithSlots = period.hourIndexes.filter(hi => getSlot(mobileDay, hi) || getMyBooking(mobileDay, hi));
                  if (hoursWithSlots.length === 0) return null;

                  return (
                    <div key={period.label}>
                      <div className="flex items-center gap-1.5 mb-2 text-sm font-semibold text-foreground">
                        <period.icon size={15} className="text-muted-foreground" />
                        {period.label}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {hoursWithSlots.map((hi) => {
                          const hour   = HOUR_LABELS[hi];
                          const mine   = getMyBooking(mobileDay, hi);
                          const status = mine ? classStatus(mobileDay, hi) : null;
                          const slot   = getSlot(mobileDay, hi);
                          const isSel  = isSelected(mobileDay, hi);
                          const past   = isPast(mobileDay, hi);
                          const t      = slot ? slotTypeFrom(slot.types) : null;

                          return (
                            <button
                              key={hi}
                              disabled={status === "completed" || (!mine && past)}
                              onClick={() => handleCellClick(mobileDay, hi)}
                              className={cn(
                                "h-14 rounded-lg text-sm font-medium flex flex-col items-center justify-center gap-0.5 border transition-colors px-2",
                                mine
                                  ? status === "completed"
                                    ? "bg-muted text-foreground/70 border-border"
                                    : status === "in-progress"
                                    ? "bg-emerald-600 text-white border-transparent"
                                    : "bg-primary text-primary-foreground border-transparent"
                                  : past
                                  ? "opacity-40 cursor-not-allowed bg-muted/20 border-border"
                                  : slot ? slotColor(slot, isSel) : ""
                              )}
                            >
                              {mine ? (
                                status === "in-progress" ? (
                                  <span className="relative flex h-3 w-3">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-60" />
                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
                                  </span>
                                ) : (
                                  <CheckCircle2 size={14} />
                                )
                              ) : past ? (
                                <Lock size={12} className="text-muted-foreground/50" />
                              ) : isSel ? (
                                <CheckCircle2 size={14} />
                              ) : t === "virtual" ? (
                                <Video size={13} />
                              ) : t === "in-person" ? (
                                <MapPin size={13} />
                              ) : (
                                <span className="flex items-center gap-1"><Video size={11} /><MapPin size={11} /></span>
                              )}
                              <span className="text-[13px] font-semibold leading-none">{hour}</span>
                              {(mine || !past) && (
                                <span className="text-[9px] font-medium leading-none opacity-80">
                                  {mine ? (status === "in-progress" ? "In progress" : status === "completed" ? "Completed" : "Your class") : isSel ? "Selected" : t === "virtual" ? "Virtual" : t === "in-person" ? "In-person" : "Virtual + In-person"}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Confirmation modal */}
        {confirming && (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-lg text-foreground">Confirm Booking</h2>
                <button onClick={() => setConfirming(false)}><X size={18} className="text-muted-foreground" /></button>
              </div>
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-muted/50 space-y-1.5">
                  <p className="text-xs text-muted-foreground">Selected slots</p>
                  {selected.map((s, i) => (
                    <div key={i} className="flex items-center justify-between gap-2">
                      <p className="text-sm text-foreground">
                        {DAY_NAMES[s.day]}, {formatDate(colDates[s.day])} · {HOUR_LABELS[s.hour]}
                      </p>
                      <span className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0",
                        s.type === "virtual" ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"
                      )}>
                        {s.type === "virtual" ? <Video size={10} /> : <MapPin size={10} />}
                        {s.type === "virtual" ? "Virtual" : "In-person"}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Credits to use</span>
                  <span className="text-sm font-bold text-primary">–{selected.length}</span>
                </div>
                <label className="flex items-start gap-2 p-3 rounded-lg border border-border cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <span className="text-xs text-foreground">
                    <span className="font-medium">Recurring weekly class</span>
                    <span className="block text-muted-foreground mt-0.5">
                      Repeats every week at this same time until cancelled. Uncheck to book this one time only.
                    </span>
                  </span>
                </label>
              </div>
              {bookingError && (
                <p className="text-sm text-destructive text-center">{bookingError}</p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirming(false)}
                  disabled={booking}
                  className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={booking}
                  className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {booking ? <><Loader2 size={14} className="animate-spin" /> Booking...</> : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Class details modal — always reachable by clicking your own class; Cancel is only
          offered when it's still upcoming and >= 24h away, per the refund policy */}
      {classModalTarget && (() => {
        const status      = classStatus(classModalTarget.day, classModalTarget.hour);
        const cancellable = status === "upcoming" && hoursUntilCell(colDates[classModalTarget.day], classModalTarget.hour) >= CANCEL_CUTOFF_HOURS;
        const close = () => { setClassModalTarget(null); setCancelError(null); };

        return (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-lg text-foreground">Class Details</h2>
                <button onClick={close}><X size={18} className="text-muted-foreground" /></button>
              </div>

              <div className="p-3 rounded-lg bg-muted/50 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">
                    {DAY_NAMES[classModalTarget.day]}, {formatDate(colDates[classModalTarget.day])} · {HOUR_LABELS[classModalTarget.hour]}
                  </p>
                  <span className={cn(
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0",
                    status === "in-progress" ? "bg-emerald-100 text-emerald-700" :
                    status === "completed" ? "bg-muted-foreground/10 text-muted-foreground" :
                    "bg-primary/10 text-primary"
                  )}>
                    {status === "in-progress" ? "In progress" : status === "completed" ? "Completed" : "Upcoming"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground capitalize">
                  {classModalTarget.type === "virtual" ? "Virtual class" : "In-person class"}
                  {teacherName && <> · with {teacherName}</>}
                </p>
              </div>

              {status === "upcoming" && (
                cancellable ? (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-100">
                    <CheckCircle2 size={14} className="text-emerald-600 mt-0.5 shrink-0" />
                    <p className="text-xs text-emerald-700">More than 24 hours away — cancelling now gets a full credit refund.</p>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/50 border border-border">
                    <Lock size={14} className="text-muted-foreground mt-0.5 shrink-0" />
                    <p className="text-xs text-muted-foreground">Less than 24 hours away — this class can no longer be cancelled here.</p>
                  </div>
                )
              )}

              {cancelError && (
                <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{cancelError}</p>
              )}

              <div className="flex gap-2">
                <button
                  onClick={close}
                  disabled={cancelling}
                  className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
                >
                  {cancellable ? "Keep Class" : "Close"}
                </button>
                {cancellable && (
                  <button
                    onClick={handleCancelConfirm}
                    disabled={cancelling}
                    className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    {cancelling ? <><Loader2 size={14} className="animate-spin" /> Cancelling...</> : "Cancel Class"}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </PlatformLayout>
  );
};

export default StudentCalendar;
