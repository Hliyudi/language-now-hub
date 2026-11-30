import { isScheduleSlotFinished } from "@/lib/scheduleTime";
import MeetingLinkButton from "@/components/platform/MeetingLinkButton";
import SlotTypePicker, { SlotChoice } from "@/components/platform/SlotTypePicker";
import { useState, useMemo, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Video, MapPin, Ban, Plus, X, Info, Loader2, Trash2, Sunrise, Sun, Moon, Repeat, CalendarOff, ChevronDown, Link as LinkIcon } from "lucide-react";
import { toast } from "sonner";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { getScheduleRangeCells, scheduleCellKey, ScheduleCell, ScheduleRange } from "@/lib/scheduleRange";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { availabilityService, AvailabilitySlot, SlotType, TemplateSlot } from "@/services/availability.service";
import { bookingsService, Booking } from "@/services/bookings.service";

const HOURS = ["6:00","7:00","8:00","9:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00","21:00","22:00","23:00"];
const DAYS  = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

const PERIODS: { label: string; icon: React.ElementType; hourIndexes: number[] }[] = [
  { label: "Morning",   icon: Sunrise, hourIndexes: [0, 1, 2, 3, 4, 5] },
  { label: "Afternoon", icon: Sun,     hourIndexes: [6, 7, 8, 9, 10, 11] },
  { label: "Evening",   icon: Moon,    hourIndexes: [12, 13, 14, 15, 16, 17] },
];

function getMondayOf(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  d.setHours(0, 0, 0, 0);
  return d;
}
function addDays(date: Date, n: number): Date {
  const d = new Date(date); d.setDate(d.getDate() + n); return d;
}
function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${monday.toLocaleDateString("en-US", opts)} – ${sunday.toLocaleDateString("en-US", opts)}, ${sunday.getFullYear()}`;
}
function toWeekStartStr(monday: Date): string {
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
}

type LocalSlotType = "virtual" | "in-person" | "blocked" | "booked";

interface LocalSlot {
  day: number;
  hour: number;
  type: LocalSlotType;
  // The real class type (virtual/in-person), kept separate from `type` above — which
  // collapses to "booked"/"blocked" for display purposes and would otherwise lose it.
  // Optional because locally-added slots (not yet round-tripped through the API) are
  // constructed without it; always present on anything that came from apiToLocal.
  realType?: SlotType;
  student?: string;
  bookingId?: string;
}

function apiToLocal(s: AvailabilitySlot): LocalSlot {
  let type: LocalSlotType;
  if (s.status === "booked")       type = "booked";
  else if (s.status === "blocked") type = "blocked";
  else type = s.type as LocalSlotType;
  return { day: s.dayIndex, hour: s.hourIndex, type, realType: s.type, student: s.bookedBy, bookingId: s.bookingId };
}

const slotConfig: Record<LocalSlotType, { bg: string; label: string; icon: React.ElementType | null }> = {
  virtual:     { bg: "bg-blue-500 text-white",                             label: "Virtual",   icon: Video },
  "in-person": { bg: "bg-emerald-500 text-white",                          label: "In-Person", icon: MapPin },
  blocked:     { bg: "bg-muted text-muted-foreground border border-border", label: "Blocked",   icon: Ban },
  booked:      { bg: "bg-amber-100 text-amber-800 border border-amber-200", label: "Booked",    icon: null },
};

type AddMode = SlotType | "blocked" | null;

// Consecutive same-type unbooked slots merge into one taller block in the desktop
// calendar instead of a stack of identical mini-cells. Booked cells never merge — each
// stays its own row so it can be opened individually.
const MERGEABLE_TYPES: LocalSlotType[] = [];

const TeacherAvailability = () => {
  const today   = useMemo(() => { const d = new Date(); d.setHours(0,0,0,0); return d; }, []);
  const nowHour = new Date().getHours();

  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart    = useMemo(() => addDays(getMondayOf(today), weekOffset * 7), [today, weekOffset]);
  const colDates     = useMemo(() => DAYS.map((_, i) => addDays(weekStart, i)), [weekStart]);
  const weekStartStr = useMemo(() => toWeekStartStr(weekStart), [weekStart]);

  const slotsApi = useApi(() => availabilityService.getMySlots(weekStartStr), [weekStartStr]);

  // Booked slots only carry the student's UID (bookedBy) — resolve it to a display name
  // instead of showing the raw ID string in the calendar cell.
  const studentsApi = useApi(() => bookingsService.getMyStudents());
  const studentNameById = useMemo(() => {
    const map = new Map<string, string>();
    (studentsApi.data ?? []).forEach(s => map.set(s.uid, s.displayName));
    return map;
  }, [studentsApi.data]);

  const [localAdded,   setLocalAdded]   = useState<LocalSlot[]>([]);
  const [localRemoved, setLocalRemoved] = useState<Set<string>>(new Set());
  const [saving, setSaving]             = useState(false);

  // Slot pending removal confirmation
  const [confirmSlot, setConfirmSlot] = useState<LocalSlot | null>(null);

  // Empty slot clicked with no add-mode selected — ask which type to add
  useEffect(() => { setLocalAdded([]); setLocalRemoved(new Set()); setConfirmSlot(null); }, [weekStartStr]);

  const [pickerSlot, setPickerSlot] = useState<{ day: number; hour: number } | null>(null);

  // Blank out slots while a week fetch is in flight — otherwise the previous week's
  // slots would keep rendering under the new date headers until the response arrives.
  // The grid itself never disappears; only its contents momentarily go empty.
  const apiSlots: LocalSlot[] = slotsApi.loading ? [] : (slotsApi.data ?? []).map(apiToLocal);
  const slots: LocalSlot[] = [
    ...apiSlots.filter(s => !localRemoved.has(`${s.day}-${s.hour}`)),
    ...localAdded.filter(s => !localRemoved.has(`${s.day}-${s.hour}`)),
  ];

  useEffect(() => {
    if (!slotsApi.loading && slotsApi.data) {
      setLocalAdded([]);
      setLocalRemoved(new Set());
    }
  }, [slotsApi.data, slotsApi.loading]);

  const [addMode, setAddMode] = useState<AddMode>(null);
  const [hovered, setHovered] = useState<{ day: number; hour: number } | null>(null);
  const [dragRange, setDragRange] = useState<ScheduleRange | null>(null);
  const suppressNextCellClickRef = useRef(false);
  const dragRangeRef = useRef<ScheduleRange | null>(null);
  const dragStartRef = useRef<ScheduleCell | null>(null);
  const dragMovedRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);

  const todayIndexInWeek = colDates.findIndex((d) => d.getTime() === today.getTime());
  const [mobileDay, setMobileDay] = useState(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
  useEffect(() => {
    setMobileDay(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr]);

  // Recurring weekly pattern — separate from the week-by-week grid above. Changing it
  // only works on weekends; the server enforces this too, this is just so the button
  // reads as disabled instead of surprising the teacher with a 403.
  const isWeekendNow = ["Sat", "Sun"].includes(new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", weekday: "short" }).format(new Date()));
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [recurringDay, setRecurringDay] = useState(0);
  const templateApi = useApi(() => availabilityService.getMyTemplate());
  const template = templateApi.data ?? [];
  const getTemplateSlot = (day: number, hour: number) =>
    template.find((t) => t.dayIndex === day && t.hourIndex === hour);

  const closeRecurringModal = () => {
    setRecurringModalOpen(false);
    templateApi.refetch();
    slotsApi.refetch();
  };

  const [templatePicker, setTemplatePicker] = useState<ScheduleCell | null>(null);
  const saveTemplateSlot = async (choice: SlotChoice) => {
    if (!templatePicker) return;
    const { day, hour } = templatePicker;
    if (!isWeekendNow) throw new Error("Recurring availability can only be changed on weekends (Sat–Sun)");
    if (choice === "remove") await availabilityService.removeMyTemplateSlot(day, hour);
    else if (choice !== "blocked") await availabilityService.setMyTemplateSlot({ dayIndex: day, hourIndex: hour, type: choice });
    templateApi.refetch();
    slotsApi.refetch();
  };

  // One-time vacation / leave blocks — layered on top of the recurring pattern, any day
  const [timeOffModalOpen, setTimeOffModalOpen] = useState(false);
  const [vacationOpen, setVacationOpen] = useState(false);
  const [vacationFrom, setVacationFrom] = useState("");
  const [vacationTo, setVacationTo] = useState("");
  const [vacationReason, setVacationReason] = useState("");
  const [savingVacation, setSavingVacation] = useState(false);
  const blockedPeriodsApi = useApi(() => availabilityService.getMyBlockedPeriods());

  const handleAddVacation = async () => {
    if (!vacationFrom || !vacationTo) return;
    setSavingVacation(true);
    try {
      await availabilityService.blockMyPeriod({ from: vacationFrom, to: vacationTo, reason: vacationReason || undefined });
      toast.success("Time off added");
      blockedPeriodsApi.refetch();
      slotsApi.refetch();
      setVacationOpen(false);
      setVacationFrom(""); setVacationTo(""); setVacationReason("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add time off");
    } finally {
      setSavingVacation(false);
    }
  };

  const handleRemoveVacation = async (periodId: string) => {
    try {
      await availabilityService.unblockMyPeriod(periodId);
      blockedPeriodsApi.refetch();
      slotsApi.refetch();
    } catch {
      toast.error("Could not remove — please try again");
    }
  };

  // Class Details modal — opened by clicking one of the teacher's own booked classes,
  // lets them set/edit the manual meeting link the student sees as "Join class".
  const [classDetailsSlot, setClassDetailsSlot]       = useState<LocalSlot | null>(null);
  const [classDetailsBooking, setClassDetailsBooking] = useState<Booking | null>(null);
  const [classDetailsLoading, setClassDetailsLoading] = useState(false);
  const [meetingLinkInput, setMeetingLinkInput]       = useState("");
  const [savingLink, setSavingLink]                   = useState(false);

  const openClassDetails = async (slot: LocalSlot) => {
    if (isScheduleSlotFinished(colDates[slot.day], slot.hour)) return;
    setClassDetailsSlot(slot);
    setClassDetailsBooking(null);
    setMeetingLinkInput("");
    if (!slot.bookingId) return;
    setClassDetailsLoading(true);
    try {
      const bookings = await bookingsService.getTeacherBookings();
      const booking = bookings.find(b => b.id === slot.bookingId) ?? null;
      setClassDetailsBooking(booking);
      setMeetingLinkInput(booking?.meetingLink ?? "");
    } catch {
      toast.error("Could not load class details");
    } finally {
      setClassDetailsLoading(false);
    }
  };

  const closeClassDetails = () => {
    setClassDetailsSlot(null);
    setClassDetailsBooking(null);
  };

  const handleSaveMeetingLink = async () => {
    if (classDetailsSlot && isScheduleSlotFinished(colDates[classDetailsSlot.day], classDetailsSlot.hour)) return;
    if (!classDetailsSlot?.bookingId) return;
    setSavingLink(true);
    try {
      const updated = await bookingsService.setMeetingLink(classDetailsSlot.bookingId, meetingLinkInput.trim());
      setClassDetailsBooking(updated);
      toast.success("Meeting link saved — the student will see it as \"Join class\"");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the link");
    } finally {
      setSavingLink(false);
    }
  };

  const isPast = (di: number, hi: number): boolean => {
    const cellDate = colDates[di];
    if (cellDate < today) return true;
    if (cellDate.getTime() === today.getTime()) return (6 + hi) <= nowHour;
    return false;
  };

  const getSlot = (day: number, hour: number) =>
    slots.find((s) => s.day === day && s.hour === hour);
  const dragCellKeys = useMemo(
    () => new Set((dragRange ? getScheduleRangeCells(dragRange) : []).map(cell => scheduleCellKey(cell.day, cell.hour))),
    [dragRange],
  );

  // starts: "day-hour" of the first hour of each mergeable run -> its length/type.
  // covered: "day-hour" of every hour after the first — skipped when rendering, since the
  // run's block (placed at its start) already spans over them. A run never crosses the
  // past/future boundary — mixing opacity states in one block would look broken.
  const dayRuns = useMemo(() => {
    const starts = new Map<string, { length: number; type: LocalSlotType }>();
    const covered = new Set<string>();
    for (let day = 0; day < DAYS.length; day++) {
      let hi = 0;
      while (hi < HOURS.length) {
        const slot = getSlot(day, hi);
        if (slot && MERGEABLE_TYPES.includes(slot.type)) {
          const pastHere = isPast(day, hi);
          let length = 1;
          while (hi + length < HOURS.length) {
            const next = getSlot(day, hi + length);
            if (next && next.type === slot.type && isPast(day, hi + length) === pastHere) length++;
            else break;
          }
          starts.set(`${day}-${hi}`, { length, type: slot.type });
          for (let k = 1; k < length; k++) covered.add(`${day}-${hi + k}`);
          hi += length;
        } else {
          hi += 1;
        }
      }
    }
    return { starts, covered };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  const setActiveDragRange = (range: ScheduleRange | null) => {
    dragRangeRef.current = range;
    setDragRange(range);
  };

  const getCellFromPoint = (clientX: number, clientY: number): ScheduleCell | null => {
    const el = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-slot-cell]");
    const raw = el?.dataset.slotCell;
    if (!raw) return null;

    const [dayRaw, hourRaw] = raw.split("-");
    const day = Number(dayRaw);
    const hour = Number(hourRaw);
    if (!Number.isInteger(day) || !Number.isInteger(hour)) return null;

    return { day, hour };
  };

  const doRemove = async (day: number, hour: number) => {
    if (isPast(day, hour)) return;
    const key = `${day}-${hour}`;
    const removedLocalSlot = localAdded.find(s => s.day === day && s.hour === hour);
    setLocalAdded(prev => prev.filter(s => !(s.day === day && s.hour === hour)));
    setLocalRemoved(prev => new Set(prev).add(key));
    setSaving(true);
    try {
      await availabilityService.removeSlot(weekStartStr, day, hour);
      toast.success("Slot removed");
      slotsApi.refetch();
    } catch (e) {
      if (removedLocalSlot) {
        setLocalAdded(prev =>
          prev.some(s => s.day === day && s.hour === hour) ? prev : [...prev, removedLocalSlot]
        );
      }
      setLocalRemoved(prev => { const n = new Set(prev); n.delete(key); return n; });
      toast.error(e instanceof Error ? e.message : "Could not remove slot — please try again");
    } finally {
      setSaving(false);
    }
  };

  const addSlots = async (cells: ScheduleCell[], mode: SlotType | "blocked", keepPickerOnError = false) => {
    if (saving || slotsApi.loading || slotsApi.refreshing) {
      if (keepPickerOnError) throw new Error("Calendar is updating. Please try again.");
      return;
    }
    const emptyCells = cells.filter(({ day, hour }) => !isPast(day, hour) && !getSlot(day, hour));
    if (emptyCells.length === 0) return;

    // Optimistic add
    const newSlots: LocalSlot[] = emptyCells.map(({ day, hour }) => ({ day, hour, type: mode }));
    setLocalAdded(prev => [...prev, ...newSlots]);
    setSaving(true);
    try {
      const results = await Promise.allSettled(
        emptyCells.map(({ day, hour }) =>
          mode === "blocked"
            ? availabilityService.blockSlot({ weekStart: weekStartStr, dayIndex: day, hourIndex: hour })
            : availabilityService.setSlot({ weekStart: weekStartStr, dayIndex: day, hourIndex: hour, type: mode }),
        ),
      );
      const failedCells = emptyCells.filter((_, index) => results[index].status === "rejected");

      if (failedCells.length > 0) {
        const failedKeys = new Set(failedCells.map(({ day, hour }) => scheduleCellKey(day, hour)));
        setLocalAdded(prev => prev.filter(s => !failedKeys.has(scheduleCellKey(s.day, s.hour))));
        const firstRejection = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        const reason = firstRejection?.reason instanceof Error ? firstRejection.reason.message : null;
        toast.error(
          failedCells.length === emptyCells.length
            ? (reason ?? "Could not save the selected range")
            : `${emptyCells.length - failedCells.length} slots saved, ${failedCells.length} failed${reason ? ` (${reason})` : ""}`,
        );
        if (keepPickerOnError) throw new Error(reason ?? "Could not save this time. Please try again.");
        return;
      }

      toast.success(
        mode === "blocked"
          ? (emptyCells.length === 1 ? "Time blocked" : `${emptyCells.length} time blocks added`)
          : emptyCells.length === 1
          ? `${mode === "virtual" ? "Virtual" : "In-Person"} slot added`
          : `${emptyCells.length} ${mode === "virtual" ? "virtual" : "in-person"} slots added`,
      );
    } finally {
      slotsApi.refetch();
      setSaving(false);
    }
  };

  const addSlot = async (day: number, hour: number, mode: SlotType | "blocked") => {
    await addSlots([{ day, hour }], mode, true);
  };

  const startDragSelection = (event: React.PointerEvent<HTMLDivElement>, day: number, hour: number) => {
    if (saving || slotsApi.loading || slotsApi.refreshing || !addMode || isPast(day, hour) || getSlot(day, hour)?.type === "booked") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const start = { day, hour };
    dragStartRef.current = start;
    dragMovedRef.current = false;
    activePointerIdRef.current = event.pointerId;
    setActiveDragRange({ start, end: start });
  };

  const finishDragSelection = async () => {
    const currentRange = dragRangeRef.current;
    const moved = dragMovedRef.current;
    dragStartRef.current = null;
    dragMovedRef.current = false;
    activePointerIdRef.current = null;
    setActiveDragRange(null);

    if (!currentRange || !addMode) {
      return;
    }

    suppressNextCellClickRef.current = true;
    window.setTimeout(() => {
      suppressNextCellClickRef.current = false;
    }, 250);

    if (!moved) {
      handleCellClick(currentRange.start.day, currentRange.start.hour);
      return;
    }

    await addSlots(getScheduleRangeCells(currentRange), addMode);
  };

  useEffect(() => {
    if (!dragRange) return;
    const moveDrag = (event: PointerEvent) => {
      if (activePointerIdRef.current !== null && event.pointerId !== activePointerIdRef.current) return;
      const cell = getCellFromPoint(event.clientX, event.clientY);
      const start = dragStartRef.current;
      if (!cell || !start || isPast(cell.day, cell.hour) || getSlot(cell.day, cell.hour)?.type === "booked") return;

      if (cell.day !== start.day || cell.hour !== start.hour) {
        dragMovedRef.current = true;
      }
      setActiveDragRange({ start, end: cell });
    };
    const endDrag = () => { void finishDragSelection(); };
    window.addEventListener("pointermove", moveDrag);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointermove", moveDrag);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragRange]);

  const handleCellClick = (day: number, hour: number) => {
    if (isScheduleSlotFinished(colDates[day], hour)) return;
    if (saving || slotsApi.loading || slotsApi.refreshing) return;
    const existing = getSlot(day, hour);
    if (existing?.type === "booked") {
      void openClassDetails(existing);
      return;
    }
    if (isPast(day, hour)) return;

    if (existing) {
      // Show confirmation before removing — same modal regardless of type
      setConfirmSlot(existing);
      return;
    }

    // No mode pre-selected — ask which type to add for this slot
    setPickerSlot({ day, hour });
  };

  const confirmAndRemove = async () => {
    if (!confirmSlot) return;
    const { day, hour } = confirmSlot;
    setConfirmSlot(null);
    await doRemove(day, hour);
  };

  const modeButtons: { mode: AddMode; label: string; icon: React.ElementType; color: string }[] = [
    { mode: "virtual",   label: "Virtual",    icon: Video,  color: "bg-blue-500 hover:bg-blue-600 text-white" },
    { mode: "in-person", label: "In-Person",  icon: MapPin, color: "bg-emerald-500 hover:bg-emerald-600 text-white" },
    { mode: "blocked",   label: "Block Time", icon: Ban,    color: "bg-muted hover:bg-muted/70 text-foreground border border-border" },
  ];

  const slotLabel = confirmSlot ? slotConfig[confirmSlot.type]?.label : "";
  const slotDay   = confirmSlot ? DAYS[confirmSlot.day] : "";
  const slotHour  = confirmSlot ? HOURS[confirmSlot.hour] : "";

  return (
    <PlatformLayout role="teacher">
      <div className="space-y-5 w-full">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-foreground">My Availability</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Click a time to choose a class type. Select a toolbar type to drag a range. Changes allowed up to 2 days before a class.</p>
          </div>
          <div className="hidden md:flex items-center gap-2">
            <button
              aria-label="Previous week"
              onClick={() => { setWeekOffset(o => o - 1); setLocalAdded([]); setLocalRemoved(new Set()); setDragRange(null); }}
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-medium px-2 min-w-[200px] text-center">
              {formatWeekRange(weekStart)}
            </span>
            <button
              aria-label="Next week"
              onClick={() => { setWeekOffset(o => o + 1); setLocalAdded([]); setLocalRemoved(new Set()); setDragRange(null); }}
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors"
            >
              <ChevronRight size={16} />
            </button>
            {(saving || slotsApi.loading || slotsApi.refreshing) && <Loader2 size={16} className="animate-spin text-muted-foreground" />}
          </div>
        </div>

        {/* Mode selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Drag range type:</span>
          {modeButtons.map((btn) => (
            <button
              key={btn.mode}
              onClick={() => { setAddMode(addMode === btn.mode ? null : btn.mode); setDragRange(null); }}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                btn.color,
                addMode === btn.mode ? "ring-2 ring-offset-1 ring-primary scale-[1.03]" : "opacity-80"
              )}
            >
              <btn.icon size={13} />
              {btn.label}
              {addMode === btn.mode && <X size={12} className="ml-1" />}
            </button>
          ))}
          {addMode && (
            <span className="basis-full sm:basis-auto inline-flex items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
              Drag mode active
            </span>
          )}
          {addMode && (
            <button onClick={() => { setAddMode(null); setDragRange(null); }} className="text-xs text-muted-foreground hover:text-foreground underline">
              Cancel
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setRecurringModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card border border-border text-foreground hover:bg-muted transition-colors"
            >
              <Repeat size={13} /> Recurring
            </button>
            <button
              onClick={() => { setTimeOffModalOpen(true); setVacationOpen(false); }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card border border-border text-foreground hover:bg-muted transition-colors"
            >
              <CalendarOff size={13} /> Time Off
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3">
          {(Object.entries(slotConfig) as [LocalSlotType, typeof slotConfig[LocalSlotType]][]).map(([type, cfg]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className={`w-3 h-3 rounded-sm ${cfg.bg}`} />
              <span className="text-xs text-muted-foreground">{cfg.label}</span>
            </div>
          ))}
        </div>

        {/* Calendar grid — desktop */}
        <div className="hidden md:block bg-card rounded-xl border border-border overflow-hidden">
          {/* Day headers */}
          <div className="grid border-b border-border" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
            <div className="h-12" />
            {DAYS.map((day, i) => {
              const colDate = colDates[i];
              const isToday = colDate.getTime() === today.getTime();
              return (
                <div key={day} className={cn("h-12 flex flex-col items-center justify-center border-l border-border", isToday && "bg-primary/5", colDate < today && "bg-muted/30")}>
                  <span className={cn("text-xs font-semibold", isToday ? "text-primary" : colDate < today ? "text-muted-foreground" : "text-foreground")}>{day}</span>
                  <span className={cn("text-[11px]", isToday ? "text-primary font-medium" : "text-muted-foreground")}>{formatDate(colDate)}</span>
                  {isToday && <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-primary" />}
                </div>
              );
            })}
          </div>

          <div className="grid" style={{ gridTemplateColumns: "56px repeat(7, 1fr)", gridAutoRows: "44px" }}>
            {HOURS.map((hour, hi) => (
              <div
                key={`label-${hi}`}
                className={cn("flex items-center justify-end pr-3", hi !== HOURS.length - 1 && "border-b border-border")}
                style={{ gridColumn: 1, gridRow: hi + 1 }}
              >
                <span className="text-[11px] text-muted-foreground">{hour}</span>
              </div>
            ))}

            {DAYS.map((_, di) =>
              HOURS.map((_, hi) => {
                const key = `${di}-${hi}`;
                if (dayRuns.covered.has(key)) return null; // spanned over by an earlier run's block

                const run = dayRuns.starts.get(key);
                if (run) {
                  const cfg  = slotConfig[run.type];
                  const past = isPast(di, hi);
                  const isLast = hi + run.length - 1 === HOURS.length - 1;
                  const endLabel = hi + run.length < HOURS.length ? HOURS[hi + run.length] : "24:00";
                  return (
                    <div
                      key={key}
                      data-slot-cell={key}
                      aria-disabled={isScheduleSlotFinished(colDates[di], hi)}
                      className={cn(
                        "border-l border-border flex items-center justify-center transition-all relative group select-none p-1",
                        !isLast && "border-b border-border",
                        past ? "cursor-not-allowed bg-muted/20" : "cursor-pointer"
                      )}
                      style={{ gridColumn: di + 2, gridRow: `${hi + 1} / span ${run.length}` }}
                      onClick={() => {
                        if (suppressNextCellClickRef.current) {
                          suppressNextCellClickRef.current = false;
                          return;
                        }
                        handleCellClick(di, hi);
                      }}
                    >
                      <div className={cn(
                        "w-full h-full rounded-md flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                        past ? "bg-muted text-muted-foreground border border-border" : cfg.bg
                      )}>
                        <span className="flex items-center gap-1">
                          {cfg.icon && <cfg.icon size={11} />}
                          <span className="truncate px-1">{cfg.label}</span>
                        </span>
                        {run.length > 1 && <span className="text-[9px] opacity-80">{HOURS[hi]}–{endLabel}</span>}
                        {run.length === 1 && !past && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleCellClick(di, hi);
                            }}
                            className="absolute right-1.5 top-1 opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-label="Remove slot"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                const slot      = getSlot(di, hi);
                const cfg       = slot ? slotConfig[slot.type] : null;
                const isHovered = hovered?.day === di && hovered?.hour === hi;
                const past      = isPast(di, hi) && (slot?.type !== "booked" || isScheduleSlotFinished(colDates[di], hi));
                const isRangePreview = !past && !slot && dragCellKeys.has(scheduleCellKey(di, hi));

                return (
                  <div
                    key={key}
                    data-slot-cell={key}
                      aria-disabled={isScheduleSlotFinished(colDates[di], hi)}
                    className={cn(
                      "border-l border-border flex items-center justify-center transition-all relative group select-none",
                      hi !== HOURS.length - 1 && "border-b border-border",
                      past ? "cursor-not-allowed bg-muted/20" : "cursor-pointer",
                      addMode && !past && !slot && "cursor-crosshair",
                      !past && !slot && "hover:bg-primary/5",
                      !past && slot?.type === "booked" && "cursor-not-allowed",
                      isRangePreview && "bg-primary/10"
                    )}
                    style={{ gridColumn: di + 2, gridRow: hi + 1, touchAction: addMode ? "none" : undefined }}
                    onPointerDown={(event) => startDragSelection(event, di, hi)}
                    onPointerEnter={() => !past && setHovered({ day: di, hour: hi })}
                    onClick={() => {
                      if (suppressNextCellClickRef.current) {
                        suppressNextCellClickRef.current = false;
                        return;
                      }
                      handleCellClick(di, hi);
                    }}
                    onMouseLeave={() => setHovered(null)}
                  >
                    {past && slot ? (
                      <div className={cn("mx-1 w-full h-8 rounded-md flex items-center justify-center gap-1 text-[11px] font-medium bg-muted text-muted-foreground border border-border")}>
                        {cfg?.icon && <cfg.icon size={11} />}
                        <span className="truncate px-1">
                          {slot.student ? (studentNameById.get(slot.student) ?? "Student") : cfg?.label}
                        </span>
                      </div>
                    ) : cfg ? (
                      <div className={cn("mx-1 w-full h-8 rounded-md flex items-center justify-center gap-1 text-[11px] font-medium", cfg.bg)}>
                        {cfg.icon && <cfg.icon size={11} />}
                        <span className="truncate px-1">
                          {slot.student ? (studentNameById.get(slot.student) ?? "Student") : cfg.label}
                        </span>
                      </div>
                    ) : (
                      !past && (isHovered || isRangePreview) && (
                        <div className={cn(
                          "mx-1 w-full h-8 rounded-md flex items-center justify-center bg-primary/10 border border-primary/30 border-dashed",
                          isRangePreview && "border-primary/50 bg-primary/10"
                        )}>
                          <Plus size={12} className="text-primary" />
                        </div>
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Calendar — mobile day view */}
        <div className="md:hidden space-y-4">
          <div className="bg-card rounded-xl border border-border p-3">
            <div className="flex items-center justify-between mb-3">
              <button
              aria-label="Previous week"
                onClick={() => { setWeekOffset(o => o - 1); setLocalAdded([]); setLocalRemoved(new Set()); setDragRange(null); }}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="flex items-center gap-1.5 text-sm font-medium">
                {formatWeekRange(weekStart)}
                {(saving || slotsApi.loading || slotsApi.refreshing) && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
              </span>
              <button
              aria-label="Next week"
                onClick={() => { setWeekOffset(o => o + 1); setLocalAdded([]); setLocalRemoved(new Set()); setDragRange(null); }}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {DAYS.map((day, i) => {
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

          <div className="space-y-5">
              {PERIODS.map((period) => (
                <div key={period.label}>
                  <div className="flex items-center gap-1.5 mb-2 text-sm font-semibold text-foreground">
                    <period.icon size={15} className="text-muted-foreground" />
                    {period.label}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {period.hourIndexes.map((hi) => {
                      const hour     = HOURS[hi];
                      const slot     = getSlot(mobileDay, hi);
                      const cfg      = slot ? slotConfig[slot.type] : null;
                      const past     = isPast(mobileDay, hi) && (slot?.type !== "booked" || isScheduleSlotFinished(colDates[mobileDay], hi));
                      const isBooked = slot?.type === "booked";

                      return (
                        <button
                          key={hi}
                          disabled={past && (!isBooked || isScheduleSlotFinished(colDates[mobileDay], hi))}
                          onClick={() => handleCellClick(mobileDay, hi)}
                          className={cn(
                            "rounded-lg text-sm font-medium flex flex-col items-center justify-center gap-0.5 border transition-colors px-2",
                            cfg ? "h-12" : "h-11",
                            past
                              ? "text-muted-foreground cursor-not-allowed bg-muted border-border"
                              : cfg
                              ? cn(cfg.bg, "border-transparent", isBooked && "cursor-not-allowed")
                              : "border-border text-foreground hover:border-primary/40 hover:bg-primary/5"
                          )}
                        >
                          {cfg ? (
                            <>
                              <span className="text-[13px] font-semibold leading-none">{hour}</span>
                              <span className="flex items-center gap-1 text-[10px] font-medium leading-none opacity-90">
                                {cfg.icon && <cfg.icon size={10} />}
                                <span className="truncate max-w-[110px]">
                                  {slot?.student ? (studentNameById.get(slot.student) ?? "Student") : cfg.label}
                                </span>
                              </span>
                            </>
                          ) : (
                            <span className="truncate">{hour}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        </div>

        {/* Policy info */}
        <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 border border-blue-100">
          <Info size={15} className="text-blue-500 shrink-0 mt-0.5" />
          <p className="text-xs text-blue-700">
            <strong>Policy:</strong> You can edit or remove availability slots up to <strong>2 days before</strong> the scheduled class. Booked slots (shown in amber) cannot be edited — contact Admin to request changes. Blocking time has no restrictions. The recurring weekly pattern can only be changed on weekends.
          </p>
        </div>
      </div>

      {/* Confirm remove dialog */}
      {confirmSlot && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <Trash2 size={18} className="text-destructive" />
              </div>
              <div>
                <h3 className="font-semibold text-foreground">Remove slot?</h3>
                <p className="text-xs text-muted-foreground mt-0.5">This action cannot be undone.</p>
              </div>
            </div>
            <div className="rounded-lg bg-muted/50 border border-border px-4 py-3 text-sm text-foreground">
              <span className="font-medium">{slotLabel}</span> — {slotDay}, {slotHour}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setConfirmSlot(null)}
                className="flex-1 h-10 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmAndRemove}
                className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Yes, remove
              </button>
            </div>
          </div>
        </div>
      )}

      {pickerSlot && <SlotTypePicker
        title="Add availability"
        description={`${DAYS[pickerSlot.day]}, ${formatDate(colDates[pickerSlot.day])} — ${HOURS[pickerSlot.hour]}`}
        hour={pickerSlot.hour} allowBlock
        onChoose={async choice => { if (choice !== "remove") await addSlot(pickerSlot.day, pickerSlot.hour, choice); }}
        onClose={() => setPickerSlot(null)}
      />}

      {templatePicker && <SlotTypePicker
        title="Recurring class type"
        description={`${DAYS[templatePicker.day]} — ${HOURS[templatePicker.hour]}. Applies to future weeks; existing bookings stay unchanged.`}
        hour={templatePicker.hour}
        allowRemove={!!getTemplateSlot(templatePicker.day, templatePicker.hour)}
        onChoose={saveTemplateSlot}
        onClose={() => setTemplatePicker(null)}
      />}

      {/* Recurring Weekly Pattern modal */}
      {recurringModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-foreground flex items-center gap-2">
                  <Repeat size={16} className="text-primary" /> Recurring Weekly Pattern
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Repeats every week, no end date.</p>
              </div>
              <button onClick={closeRecurringModal}><X size={18} className="text-muted-foreground" /></button>
            </div>

            {!isWeekendNow && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <Info size={13} className="text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700">
                  Viewing only — the recurring pattern can only be changed on weekends (Saturday–Sunday).
                </p>
              </div>
            )}

            <div className="grid grid-cols-7 gap-1">
              {DAYS.map((day, i) => (
                <button
                  key={day}
                  onClick={() => setRecurringDay(i)}
                  className={cn(
                    "py-2 rounded-lg border text-xs font-medium transition-colors",
                    recurringDay === i ? "border-primary bg-primary/5 text-primary" : "border-transparent text-muted-foreground hover:bg-muted"
                  )}
                >
                  {day}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              {PERIODS.map((period) => (
                <div key={period.label}>
                  <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-foreground">
                    <period.icon size={13} className="text-muted-foreground" />
                    {period.label}
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {period.hourIndexes.map((hi) => {
                      const slot = getTemplateSlot(recurringDay, hi);
                      const cfg = slot ? slotConfig[slot.type as "virtual" | "in-person"] : null;
                      return (
                        <button
                          key={hi}
                          disabled={!isWeekendNow}
                          onClick={() => setTemplatePicker({ day: recurringDay, hour: hi })}
                          className={cn(
                            "h-11 rounded-lg text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 border transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                            cfg ? cn(cfg.bg, "border-transparent") : "border-border text-foreground hover:border-primary/40 hover:bg-primary/5"
                          )}
                        >
                          {cfg?.icon && <cfg.icon size={11} />}
                          <span>{HOURS[hi]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-muted-foreground">
              Select a time, then choose its class type or remove it from the pattern. This applies to every future week automatically.
            </p>

            <button
              onClick={closeRecurringModal}
              className="w-full h-9 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Time Off modal — list view by default, switches to the add-form view (vacationOpen) */}
      {timeOffModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <CalendarOff size={16} className="text-primary" /> Time Off
              </h3>
              <button onClick={() => { setTimeOffModalOpen(false); setVacationOpen(false); }} disabled={savingVacation}>
                <X size={18} className="text-muted-foreground" />
              </button>
            </div>

            {vacationOpen ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1.5">From</label>
                    <input
                      type="date"
                      value={vacationFrom}
                      onChange={(e) => setVacationFrom(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1.5">To</label>
                    <input
                      type="date"
                      value={vacationTo}
                      onChange={(e) => setVacationTo(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-foreground block mb-1.5">Reason (optional)</label>
                  <input
                    value={vacationReason}
                    onChange={(e) => setVacationReason(e.target.value)}
                    placeholder="e.g. Vacation"
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setVacationOpen(false)}
                    disabled={savingVacation}
                    className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleAddVacation}
                    disabled={savingVacation || !vacationFrom || !vacationTo}
                    className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {savingVacation ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : "Add"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  onClick={() => setVacationOpen(true)}
                  className="w-full h-9 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus size={13} /> Add Time Off
                </button>
                {(blockedPeriodsApi.data?.length ?? 0) > 0 ? (
                  <div className="border border-border rounded-lg divide-y divide-border max-h-64 overflow-y-auto">
                    {blockedPeriodsApi.data!.map((p) => (
                      <div key={p.id} className="flex items-center justify-between px-3 py-2.5">
                        <div>
                          <p className="text-xs font-medium text-foreground">{p.from} → {p.to}</p>
                          {p.reason && <p className="text-[11px] text-muted-foreground">{p.reason}</p>}
                        </div>
                        <button onClick={() => handleRemoveVacation(p.id)} className="text-muted-foreground hover:text-destructive transition-colors">
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground text-center py-4">No time off scheduled.</p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Class Details modal — opened by clicking one of your own booked classes */}
      {classDetailsSlot && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-foreground">Class Details</h3>
              <button onClick={closeClassDetails}><X size={18} className="text-muted-foreground" /></button>
            </div>

            {classDetailsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 size={20} className="animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                <div className="rounded-lg bg-muted/50 border border-border px-4 py-3 space-y-1">
                  <p className="text-sm font-medium text-foreground capitalize">
                    {classDetailsSlot.realType === "in-person" ? "In-Person" : "Virtual"} class — {DAYS[classDetailsSlot.day]}, {HOURS[classDetailsSlot.hour]}
                  </p>
                  {classDetailsBooking ? (
                    <p className="text-[11px] text-muted-foreground capitalize">
                      Status: {classDetailsBooking.status.replace("_", " ")}
                      {classDetailsBooking.isRecurring && " · Recurring"}
                    </p>
                  ) : !classDetailsSlot.bookingId && (
                    <p className="text-[11px] text-amber-600">No linked booking found for this slot.</p>
                  )}
                </div>

                {classDetailsSlot.realType === "virtual" && (
                  <div>
                    <MeetingLinkButton savedLink={classDetailsBooking?.meetingLink} />
                    <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                      <LinkIcon size={12} /> Meeting link
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        value={meetingLinkInput}
                        onChange={(e) => setMeetingLinkInput(e.target.value)}
                        placeholder="https://zoom.us/j/…"
                        disabled={savingLink || !classDetailsSlot.bookingId}
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                      />
                      <div className="flex shrink-0 items-center justify-end gap-2">
                        <button
                          onClick={handleSaveMeetingLink}
                          disabled={savingLink || !classDetailsSlot.bookingId}
                          className="px-3 h-9 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 shrink-0"
                        >
                          {savingLink ? <Loader2 size={13} className="animate-spin" /> : "Save"}
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Manual link only — no automatic Zoom/Teams integration yet. The student sees this as "Join class" once saved.
                    </p>
                  </div>
                )}
              </>
            )}

            <button
              onClick={closeClassDetails}
              className="w-full h-9 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </PlatformLayout>
  );
};

export default TeacherAvailability;
