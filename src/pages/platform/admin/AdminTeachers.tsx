import { isScheduleSlotFinished } from "@/lib/scheduleTime";
import MeetingLinkButton from "@/components/platform/MeetingLinkButton";
import SlotTypePicker, { SlotChoice } from "@/components/platform/SlotTypePicker";
import { useState, useMemo, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Video, MapPin, Ban, Plus, X, Users, CalendarDays, Loader2, Search, ChevronDown, UserPlus, Eye, EyeOff, Sunrise, Sun, Moon, Repeat, CalendarOff, Info, Link as LinkIcon, ArrowRightLeft, UserRound, Mail, Phone, Languages as LanguagesIcon, Pencil } from "lucide-react";
import { toast } from "sonner";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { AddLanguageButton } from "@/components/platform/AddLanguageButton";
import { getScheduleRangeCells, scheduleCellKey, ScheduleCell, ScheduleRange } from "@/lib/scheduleRange";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { availabilityService, AvailabilitySlot, SlotType } from "@/services/availability.service";
import { UserStatusAction } from "@/components/platform/UserStatusAction";
import { usersService, User } from "@/services/users.service";
import { bookingsService, ClassType, Booking } from "@/services/bookings.service";
import { languagesService } from "@/services/languages.service";
import { LANGUAGES } from "@/lib/languages";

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
  return `${formatDate(monday)} – ${formatDate(sunday)}`;
}
function toWeekStartStr(monday: Date): string {
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
}
function classDateTime(weekStart: string, dayIndex: number, hourIndex: number): Date {
  const date = new Date(`${weekStart}T00:00:00`);
  date.setDate(date.getDate() + dayIndex);
  date.setHours(Number(HOURS[hourIndex]?.split(":")[0] ?? 0), 0, 0, 0);
  return date;
}
function shouldRefundByDefault(booking: Booking): boolean {
  return (classDateTime(booking.weekStart, booking.dayIndex, booking.hourIndex).getTime() - Date.now()) / 3_600_000 >= 24;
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
  if (s.status === "booked") type = "booked";
  else if (s.status === "blocked") type = "blocked";
  else type = s.type as LocalSlotType;
  return { day: s.dayIndex, hour: s.hourIndex, type, realType: s.type, student: s.bookedBy, bookingId: s.bookingId };
}

const slotConfig: Record<LocalSlotType, { bg: string; label: string; icon: React.ElementType | null }> = {
  virtual:     { bg: "bg-blue-500 text-white",                              label: "Virtual",   icon: Video },
  "in-person": { bg: "bg-emerald-500 text-white",                           label: "In-Person", icon: MapPin },
  blocked:     { bg: "bg-muted text-muted-foreground border border-border",  label: "Blocked",   icon: Ban },
  booked:      { bg: "bg-amber-100 text-amber-800 border border-amber-200",  label: "Booked",    icon: null },
};

type AddMode = SlotType | "blocked" | null;

// Consecutive same-type unbooked slots merge into one taller block in the desktop
// calendar instead of a stack of identical mini-cells. Booked cells never merge — each
// stays its own row so it can be opened/edited individually.
const MERGEABLE_TYPES: LocalSlotType[] = ["virtual", "in-person", "blocked"];

const AdminTeachers = () => {
  const today = useMemo(() => { const d = new Date(); d.setHours(0,0,0,0); return d; }, []);

  const [weekOffset, setWeekOffset] = useState(0);
  const weekStart    = useMemo(() => addDays(getMondayOf(today), weekOffset * 7), [today, weekOffset]);
  const colDates     = useMemo(() => DAYS.map((_, i) => addDays(weekStart, i)), [weekStart]);
  const weekStartStr = useMemo(() => toWeekStartStr(weekStart), [weekStart]);

  const isPast = (day: number, hour: number) => isScheduleSlotFinished(colDates[day], hour);

  const todayIndexInWeek = colDates.findIndex((d) => d.getTime() === today.getTime());
  const [mobileDay, setMobileDay] = useState(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
  useEffect(() => {
    setMobileDay(todayIndexInWeek >= 0 ? todayIndexInWeek : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr]);

  const teachersApi = useApi(() => usersService.getAll("teacher"));
  const [changedTeachers, setChangedTeachers] = useState<Record<string, boolean>>({});
  const allTeachers = (teachersApi.data ?? []).map(teacher => ({ ...teacher, disabled: changedTeachers[teacher.uid] ?? teacher.disabled }));
  const teachers = allTeachers.filter(teacher => !teacher.disabled);
  const disabledTeachers = allTeachers.filter(teacher => teacher.disabled);

  // Admin-editable list (see AddLanguageButton) — falls back to the static defaults
  // while it loads so the picker isn't empty on first paint.
  const languagesApi = useApi(() => languagesService.list());
  const languages = languagesApi.data ?? LANGUAGES;

  // Booked slots only carry the student's UID (bookedBy) — resolve it to a display name
  // instead of showing the raw ID string in the calendar cell.
  const studentsApi = useApi(() => usersService.getAll("student"));
  const studentNameById = useMemo(() => {
    const map = new Map<string, string>();
    (studentsApi.data ?? []).forEach(s => map.set(s.uid, s.displayName));
    return map;
  }, [studentsApi.data]);

  const [selectedUid, setSelectedUid]   = useState<string | null>(null);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [selectorOpen, setSelectorOpen]   = useState(false);

  const selectedTeacher = allTeachers.find(t => t.uid === selectedUid) ?? teachers[0] ?? null;
  const activeUid       = selectedTeacher?.uid ?? null;

  const [dropdownPage, setDropdownPage] = useState(1);
  const DROPDOWN_PAGE_SIZE = 20;

  const filteredTeachers = teachers.filter(t =>
    t.displayName.toLowerCase().includes(teacherSearch.toLowerCase()) ||
    t.email.toLowerCase().includes(teacherSearch.toLowerCase())
  );
  const dropdownTotalPages = Math.max(1, Math.ceil(filteredTeachers.length / DROPDOWN_PAGE_SIZE));
  const pagedTeachers = filteredTeachers.slice(
    (dropdownPage - 1) * DROPDOWN_PAGE_SIZE,
    dropdownPage * DROPDOWN_PAGE_SIZE,
  );

  useEffect(() => { setDropdownPage(1); }, [teacherSearch]);

  const slotsApi = useApi(
    () => activeUid ? availabilityService.getTeacherSlots(activeUid, weekStartStr) : Promise.resolve([]),
    [activeUid, weekStartStr]
  );

  const [localAdded, setLocalAdded]     = useState<LocalSlot[]>([]);
  const [localRemoved, setLocalRemoved] = useState<Set<string>>(new Set());
  const [saving, setSaving]             = useState(false);
  const [addMode, setAddMode]           = useState<AddMode>(null);
  const [dragRange, setDragRange]       = useState<ScheduleRange | null>(null);
  const suppressNextCellClickRef        = useRef(false);
  const dragRangeRef                    = useRef<ScheduleRange | null>(null);
  const dragStartRef                    = useRef<ScheduleCell | null>(null);
  const dragMovedRef                    = useRef(false);
  const activePointerIdRef              = useRef<number | null>(null);

  // Assign Class modal — books a real class for a student, on behalf of the selected teacher
  const [assignModal, setAssignModal]       = useState(false);
  const [assignDay, setAssignDay]           = useState<number | null>(null);
  const [assignHour, setAssignHour]         = useState<number | null>(null);
  const [assignType, setAssignType]         = useState<ClassType>("virtual");
  const [studentSearch, setStudentSearch]   = useState("");
  const [assignStudentUid, setAssignStudentUid] = useState<string | null>(null);
  const [studentDropdownOpen, setStudentDropdownOpen] = useState(false);
  const [assigning, setAssigning]           = useState(false);
  const [assignError, setAssignError]       = useState<string | null>(null);
  // Set when the modal was opened by clicking an existing, unbooked availability slot —
  // lets the admin edit it (student/day/time/type) or remove it, instead of only creating new.
  const [assignEditingSlot, setAssignEditingSlot] = useState<LocalSlot | null>(null);
  // All hour indexes covered by the merged block that was clicked (just [hour] for a
  // standalone one-hour slot) — lets the modal list them so individual hours can be
  // trimmed off a multi-hour block instead of only guessing from its start time.
  const [assignEditingHours, setAssignEditingHours] = useState<number[]>([]);
  const [removingHour, setRemovingHour] = useState<number | null>(null);

  const students = (studentsApi.data ?? []).filter(student => !student.disabled);
  const filteredStudents = students.filter(s =>
    s.displayName.toLowerCase().includes(studentSearch.toLowerCase()) ||
    s.email.toLowerCase().includes(studentSearch.toLowerCase())
  );
  const selectedStudent = students.find(s => s.uid === assignStudentUid) ?? null;

  const openAssignModal = (
    day: number | null,
    hour: number | null,
    existingSlot: LocalSlot | null = null,
    runHours: number[] = [],
  ) => {
    setAssignDay(day);
    setAssignHour(hour);
    setAssignType(existingSlot?.type === "in-person" ? "in-person" : "virtual");
    setAssignStudentUid(null);
    setStudentSearch("");
    setAssignError(null);
    setAssignEditingSlot(existingSlot);
    setAssignEditingHours(runHours);
    setAssignModal(true);
  };

  const closeAssignModal = () => {
    setAssignModal(false);
    setStudentDropdownOpen(false);
    setAssignEditingSlot(null);
    setAssignEditingHours([]);
  };

  const handleAssignClass = async () => {
    if (!activeUid || assignDay === null || assignHour === null) return;
    setAssigning(true);
    setAssignError(null);
    try {
      const movedFrom = assignEditingSlot && (assignEditingSlot.day !== assignDay || assignEditingSlot.hour !== assignHour)
        ? assignEditingSlot
        : null;

      if (assignStudentUid) {
        // Student picked — creates a real booking (credit deducted, slot marked booked)
        // for just this one hour, even if it's part of a larger merged block.
        await bookingsService.adminCreate({
          studentId: assignStudentUid,
          teacherId: activeUid,
          weekStart: weekStartStr,
          dayIndex: assignDay,
          hourIndex: assignHour,
          type: assignType,
        });
        toast.success(`Class assigned to ${selectedStudent?.displayName ?? "student"}`);
      } else if (assignEditingHours.length > 1 && !movedFrom) {
        // Editing a multi-hour block without moving it — apply the type change to every
        // hour in the block, matching what changing Type visually implies here. Changing
        // just one hour of a block instead is still possible: trim it out via its "×"
        // chip first, then re-add it separately with the type you want.
        //
        const sorted = [...assignEditingHours].sort((a, b) => a - b);

        await Promise.all(
          sorted.map(h =>
            availabilityService.adminSetSlot(activeUid, {
              weekStart: weekStartStr,
              dayIndex: assignDay,
              hourIndex: h,
              type: assignType,
            }),
          ),
        );
        toast.success(`${assignEditingHours.length} hours updated to ${assignType === "in-person" ? "In-Person" : "Virtual"}`);
      } else {
        // No student — just opens up the slot on the teacher's availability, same as
        // clicking a cell with an Add mode selected.
        await availabilityService.adminSetSlot(activeUid, {
          weekStart: weekStartStr,
          dayIndex: assignDay,
          hourIndex: assignHour,
          type: assignType,
        });
        toast.success(assignEditingSlot ? "Slot updated" : "Class added to teacher's schedule");
      }

      // Editing moved the slot to a different day/hour — clear out the old position.
      if (movedFrom) {
        await availabilityService.adminRemoveSlot(activeUid, weekStartStr, movedFrom.day, movedFrom.hour);
      }

      slotsApi.refetch();
      closeAssignModal();
    } catch (e) {
      setAssignError(e instanceof Error ? e.message : "Failed to add class");
    } finally {
      setAssigning(false);
    }
  };

  const handleDeleteAssignedSlot = async () => {
    if (!activeUid || !assignEditingSlot) return;
    const hoursToRemove = assignEditingHours.length > 0 ? assignEditingHours : [assignEditingSlot.hour];
    setAssigning(true);
    setAssignError(null);
    try {
      await Promise.all(
        hoursToRemove.map(h => availabilityService.adminRemoveSlot(activeUid, weekStartStr, assignEditingSlot.day, h)),
      );
      toast.success(hoursToRemove.length > 1 ? `${hoursToRemove.length} hours removed` : "Slot removed");
      slotsApi.refetch();
      closeAssignModal();
    } catch (e) {
      slotsApi.refetch();
      setAssignError(e instanceof Error ? e.message : "Could not remove the slot");
    } finally {
      setAssigning(false);
    }
  };

  // Trims a single hour off a multi-hour block without closing the modal, so the admin
  // can see the updated list and keep going if there's more to remove.
  const handleRemoveRunHour = async (hour: number) => {
    if (!activeUid || !assignEditingSlot) return;
    setRemovingHour(hour);
    try {
      await availabilityService.adminRemoveSlot(activeUid, weekStartStr, assignEditingSlot.day, hour);
      const remaining = assignEditingHours.filter(h => h !== hour);
      setAssignEditingHours(remaining);
      if (assignHour === hour) setAssignHour(remaining[0] ?? null);
      slotsApi.refetch();
      if (remaining.length === 0) closeAssignModal(); // nothing left to edit
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove that hour");
    } finally {
      setRemovingHour(null);
    }
  };

  // Add teacher modal
  const [addModal, setAddModal]       = useState(false);
  const [newName, setNewName]         = useState("");
  const [newEmail, setNewEmail]       = useState("");
  const [newPhone, setNewPhone]       = useState("");
  const [newPass, setNewPass]         = useState("");
  const [showPass, setShowPass]       = useState(false);
  const [newLanguages, setNewLanguages] = useState<string[]>(["English"]);
  const [creating, setCreating]       = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const toggleNewLanguage = (lang: string) => {
    setNewLanguages(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang]);
  };

  const handleCreate = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await usersService.adminCreate({ displayName: newName.trim(), email: newEmail.trim(), phone: newPhone.trim(), password: newPass, role: "teacher", languages: newLanguages });
      if (created.emailSent) {
        toast.success(`Teacher "${newName.trim()}" created and email sent`);
      } else {
        toast.warning(`Teacher "${newName.trim()}" created, but email was not sent`);
      }
      teachersApi.refetch();
      setAddModal(false);
      setNewName(""); setNewEmail(""); setNewPhone(""); setNewPass(""); setNewLanguages(["English"]);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Failed to create teacher");
    } finally {
      setCreating(false);
    }
  };

  // Teacher Info modal — profile view for the selected teacher, with an edit mode for
  // name/phone/languages
  const [teacherDetailsOpen, setTeacherDetailsOpen] = useState(false);
  const [teacherEditMode, setTeacherEditMode]       = useState(false);
  const [editTeacherName, setEditTeacherName]       = useState("");
  const [editTeacherPhone, setEditTeacherPhone]     = useState("");
  const [editTeacherLanguages, setEditTeacherLanguages] = useState<string[]>([]);
  const [savingTeacherEdit, setSavingTeacherEdit]   = useState(false);

  const openTeacherDetails = () => {
    if (!selectedTeacher) return;
    setEditTeacherName(selectedTeacher.displayName);
    setEditTeacherPhone(selectedTeacher.phone ?? "");
    setEditTeacherLanguages(selectedTeacher.languages ?? []);
    setTeacherEditMode(false);
    setTeacherDetailsOpen(true);
  };

  const toggleEditTeacherLanguage = (lang: string) => {
    setEditTeacherLanguages(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang]);
  };

  const handleSaveTeacherEdit = async () => {
    if (!selectedTeacher) return;
    setSavingTeacherEdit(true);
    try {
      await usersService.adminUpdate(selectedTeacher.uid, {
        displayName: editTeacherName.trim(),
        phone: editTeacherPhone.trim(),
        languages: editTeacherLanguages,
      });
      toast.success("Teacher info updated");
      teachersApi.refetch();
      setTeacherEditMode(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update teacher info");
    } finally {
      setSavingTeacherEdit(false);
    }
  };

  // Recurring weekly pattern for the selected teacher — admin bypasses the weekend-only
  // restriction that applies to teachers editing their own pattern. Lives in its own
  // modal (opened from the toolbar) rather than an inline card.
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [recurringDay, setRecurringDay] = useState(0);
  const templateApi = useApi(
    () => activeUid ? availabilityService.getTeacherTemplate(activeUid) : Promise.resolve([]),
    [activeUid]
  );
  const template = templateApi.data ?? [];
  const getTemplateSlot = (day: number, hour: number) =>
    template.find(t => t.dayIndex === day && t.hourIndex === hour);

  const closeRecurringModal = () => {
    setRecurringModalOpen(false);
    templateApi.refetch();
    slotsApi.refetch();
  };

  const [templatePicker, setTemplatePicker] = useState<ScheduleCell | null>(null);
  const saveTemplateSlot = async (choice: SlotChoice) => {
    if (!templatePicker) return;
    const { day, hour } = templatePicker;
    if (!activeUid) return;
    if (choice === "remove") await availabilityService.adminRemoveTemplateSlot(activeUid, day, hour);
    else if (choice !== "blocked") await availabilityService.adminSetTemplateSlot(activeUid, { dayIndex: day, hourIndex: hour, type: choice });
    templateApi.refetch();
    slotsApi.refetch();
  };

  // One-time vacation / leave blocks, scoped to the selected teacher. Lives in its own
  // modal (opened from the toolbar); vacationOpen switches that modal between the list
  // view and the add-form view instead of opening a second, stacked modal.
  const [timeOffModalOpen, setTimeOffModalOpen] = useState(false);
  const [vacationOpen, setVacationOpen]     = useState(false);
  const [vacationFrom, setVacationFrom]     = useState("");
  const [vacationTo, setVacationTo]         = useState("");
  const [vacationReason, setVacationReason] = useState("");
  const [savingVacation, setSavingVacation] = useState(false);
  const blockedPeriodsApi = useApi(
    () => activeUid ? availabilityService.getTeacherBlockedPeriods(activeUid) : Promise.resolve([]),
    [activeUid]
  );

  const handleAddVacation = async () => {
    if (!activeUid || !vacationFrom || !vacationTo) return;
    setSavingVacation(true);
    try {
      await availabilityService.adminBlockPeriod(activeUid, { from: vacationFrom, to: vacationTo, reason: vacationReason || undefined });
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
    if (!activeUid) return;
    try {
      await availabilityService.adminUnblockPeriod(activeUid, periodId);
      blockedPeriodsApi.refetch();
      slotsApi.refetch();
    } catch {
      toast.error("Could not remove — please try again");
    }
  };

  // Class Details modal — opened by clicking an already-booked cell
  const [classDetailsSlot, setClassDetailsSlot]       = useState<LocalSlot | null>(null);
  const [classDetailsBooking, setClassDetailsBooking] = useState<Booking | null>(null);
  const [classDetailsLoading, setClassDetailsLoading] = useState(false);
  const [meetingLinkInput, setMeetingLinkInput]       = useState("");
  const [savingLink, setSavingLink]                   = useState(false);
  const [reassignToUid, setReassignToUid]             = useState<string | null>(null);
  const [reassigning, setReassigning]                 = useState(false);
  const [cancelClassOpen, setCancelClassOpen]         = useState(false);
  const [cancelClassReason, setCancelClassReason]     = useState("");
  const [cancelClassScope, setCancelClassScope]       = useState<"single" | "series">("single");
  const [cancelRefundCredit, setCancelRefundCredit]   = useState(true);
  const [cancellingClass, setCancellingClass]         = useState(false);

  const openClassDetails = async (slot: LocalSlot) => {
    setClassDetailsSlot(slot);
    setClassDetailsBooking(null);
    setMeetingLinkInput("");
    setReassignToUid(null);
    setCancelClassOpen(false);
    setCancelClassReason("");
    setCancelClassScope("single");
    setCancelRefundCredit(true);
    if (!slot.bookingId || !activeUid) return;
    setClassDetailsLoading(true);
    try {
      const bookings = await bookingsService.getByTeacher(activeUid);
      const booking = bookings.find(b => b.id === slot.bookingId) ?? null;
      setClassDetailsBooking(booking);
      setCancelRefundCredit(booking ? shouldRefundByDefault(booking) : true);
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
    setReassignToUid(null);
    setCancelClassOpen(false);
    setCancelRefundCredit(true);
  };

  const handleSaveMeetingLink = async () => {
    if (!classDetailsSlot?.bookingId) return;
    setSavingLink(true);
    try {
      const updated = await bookingsService.setMeetingLink(classDetailsSlot.bookingId, meetingLinkInput.trim());
      setClassDetailsBooking(updated);
      toast.success("Meeting link saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the link");
    } finally {
      setSavingLink(false);
    }
  };

  const handleReassignTeacher = async () => {
    if (!classDetailsSlot?.bookingId || !reassignToUid) return;
    setReassigning(true);
    try {
      await bookingsService.reassignTeacher(classDetailsSlot.bookingId, reassignToUid);
      toast.success("Class reassigned to another teacher");
      slotsApi.refetch();
      closeClassDetails();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reassign the class");
    } finally {
      setReassigning(false);
    }
  };

  const handleRemoveOrphanSlot = async () => {
    if (!activeUid || !classDetailsSlot || cancellingClass) return;
    setCancellingClass(true);
    try {
      await availabilityService.adminRemoveSlot(activeUid, weekStartStr, classDetailsSlot.day, classDetailsSlot.hour);
      slotsApi.refetch();
      closeClassDetails();
      toast.success("Slot removed");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not remove slot"); }
    finally { setCancellingClass(false); }
  };

  const handleCancelClass = async () => {
    if (!classDetailsSlot?.bookingId) return;
    setCancellingClass(true);
    try {
      await bookingsService.adminCancel(
        classDetailsSlot.bookingId,
        {
          reason: cancelClassReason || undefined,
          scope: classDetailsBooking?.seriesId ? cancelClassScope : undefined,
          refundCredit: cancelRefundCredit,
        },
      );
      toast.success(cancelRefundCredit ? "Class cancelled and credit returned" : "Class cancelled without refund");
      slotsApi.refetch();
      closeClassDetails();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not cancel the class");
    } finally {
      setCancellingClass(false);
    }
  };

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

  const getSlot = (d: number, h: number) => slots.find(s => s.day === d && s.hour === h);
  const dragCellKeys = useMemo(
    () => new Set((dragRange ? getScheduleRangeCells(dragRange) : []).map(cell => scheduleCellKey(cell.day, cell.hour))),
    [dragRange],
  );

  // starts: "day-hour" of the first hour of each mergeable run -> its length/type.
  // covered: "day-hour" of every hour after the first in a run — skipped entirely when
  // rendering, since the run's block (placed at its start) already spans over them.
  const dayRuns = useMemo(() => {
    const starts = new Map<string, { length: number; type: LocalSlotType }>();
    const covered = new Set<string>();
    for (let day = 0; day < DAYS.length; day++) {
      let hi = 0;
      while (hi < HOURS.length) {
        const slot = getSlot(day, hi);
        if (slot && MERGEABLE_TYPES.includes(slot.type)) {
          let length = 1;
          while (hi + length < HOURS.length) {
            const next = getSlot(day, hi + length);
            if (next && next.type === slot.type && isPast(day, hi + length) === isPast(day, hi)) length++;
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

  const addSlots = async (cells: ScheduleCell[], mode: SlotType | "blocked", keepPickerOnError = false) => {
    if (saving || slotsApi.loading || slotsApi.refreshing) {
      if (keepPickerOnError) throw new Error("Calendar is updating. Please try again.");
      return;
    }
    if (!activeUid) return;
    const emptyCells = cells.filter(({ day, hour }) => !getSlot(day, hour));
    if (emptyCells.length === 0) return;

    const newSlots = emptyCells.map(({ day, hour }) => ({ day, hour, type: mode === "blocked" ? "blocked" as const : mode as LocalSlotType }));
    setLocalAdded(prev => [...prev, ...newSlots]);
    setSaving(true);
    try {
      const results = await Promise.allSettled(
        emptyCells.map(({ day, hour }) =>
          mode === "blocked"
            ? availabilityService.adminBlockSlot(activeUid, { weekStart: weekStartStr, dayIndex: day, hourIndex: hour })
            : availabilityService.adminSetSlot(activeUid, {
                weekStart: weekStartStr,
                dayIndex: day,
                hourIndex: hour,
                type: mode,
              }),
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
          : (emptyCells.length === 1 ? "Slot added" : `${emptyCells.length} slots added`),
      );
    } finally {
      slotsApi.refetch();
      setSaving(false);
    }
  };

  const startDragSelection = (event: React.PointerEvent<HTMLDivElement>, day: number, hour: number) => {
    if (saving || slotsApi.loading || slotsApi.refreshing || !addMode || !activeUid || getSlot(day, hour)?.type === "booked") return;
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
      await handleCell(currentRange.start.day, currentRange.start.hour);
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
      if (!cell || !start || getSlot(cell.day, cell.hour)?.type === "booked") return;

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

  // Directly deletes a non-booked slot (blocked or available) — used for bulk/drag edits
  // and the quick-remove "X" hover button, which should never open the edit modal.
  const quickRemoveSlot = async (day: number, hour: number) => {
    if (!activeUid) return;
    const existing = getSlot(day, hour);
    if (!existing || existing.type === "booked") return;

    const key = `${day}-${hour}`;
    const removedLocalSlot = localAdded.find(s => s.day === day && s.hour === hour);
    setLocalAdded(prev => prev.filter(s => !(s.day === day && s.hour === hour)));
    setLocalRemoved(prev => new Set(prev).add(key));
    setSaving(true);
    try {
      await availabilityService.adminRemoveSlot(activeUid, weekStartStr, day, hour);
      slotsApi.refetch();
    } catch (e) {
      if (removedLocalSlot) {
        setLocalAdded(prev =>
          prev.some(s => s.day === day && s.hour === hour) ? prev : [...prev, removedLocalSlot]
        );
      }
      setLocalRemoved(prev => { const n = new Set(prev); n.delete(key); return n; });
      toast.error(e instanceof Error ? e.message : "Could not remove slot");
      return false;
    } finally { setSaving(false); }
    return true;
  };

  // Blocked (Block Time) cell clicked — confirm before removing, same as Virtual/In-Person
  // opening their own modal, instead of deleting it outright on a bare click. If it's a
  // merged multi-hour block, every hour in it is listed so one can be trimmed at a time —
  // same idea as the hour chips in the Edit Slot modal.
  const [confirmBlockedSlot, setConfirmBlockedSlot] = useState<LocalSlot | null>(null);
  const [confirmBlockedHours, setConfirmBlockedHours] = useState<number[]>([]);
  const [removingBlockedHour, setRemovingBlockedHour] = useState<number | null>(null);

  const closeConfirmBlocked = () => {
    setConfirmBlockedSlot(null);
    setConfirmBlockedHours([]);
  };

  const handleConfirmRemoveBlocked = async () => {
    if (!confirmBlockedSlot) return;
    const { day, hour } = confirmBlockedSlot;
    closeConfirmBlocked();
    await quickRemoveSlot(day, hour);
  };

  const handleRemoveConfirmBlockedHour = async (hour: number) => {
    if (!confirmBlockedSlot) return;
    setRemovingBlockedHour(hour);
    try {
      if (!await quickRemoveSlot(confirmBlockedSlot.day, hour)) return;
      const remaining = confirmBlockedHours.filter(h => h !== hour);
      setConfirmBlockedHours(remaining);
      if (remaining.length === 0) closeConfirmBlocked();
    } finally {
      setRemovingBlockedHour(null);
    }
  };

  const handleRemoveAllConfirmedBlocked = async () => {
    if (!confirmBlockedSlot) return;
    const hours = confirmBlockedHours;
    closeConfirmBlocked();
    await Promise.allSettled(hours.map(h => quickRemoveSlot(confirmBlockedSlot.day, h)));
    slotsApi.refetch();
  };

  const handleCell = async (day: number, hour: number) => {
    if (saving || slotsApi.loading || slotsApi.refreshing) return;
    if (!activeUid) return;
    const existing = getSlot(day, hour);
    if (existing?.type === "booked") {
      await openClassDetails(existing);
      return;
    }

    if (existing && existing.type !== "blocked") {
      // Unbooked Virtual/In-Person slot — always open it for editing (assign a student,
      // change type/day/time, or remove it) instead of deleting it outright on a bare
      // click. Add mode only affects empty cells below; it never auto-deletes on click.
      // If this hour is part of a merged multi-hour block, pass along every hour in it so
      // the modal can list them individually instead of only knowing the block's start.
      const run = dayRuns.starts.get(`${day}-${hour}`);
      const runHours = run ? Array.from({ length: run.length }, (_, i) => hour + i) : [hour];
      openAssignModal(day, hour, existing, runHours);
      return;
    }

    if (existing) {
      // Blocked (Block Time) cell — confirm before removing. If it's part of a merged
      // multi-hour block, list every hour in it (same logic as the Edit Slot modal).
      const run = dayRuns.starts.get(`${day}-${hour}`);
      const runHours = run ? Array.from({ length: run.length }, (_, i) => hour + i) : [hour];
      setConfirmBlockedSlot(existing);
      setConfirmBlockedHours(runHours);
      return;
    }

    setPickerSlot({ day, hour });
  };

  const [pickerSlot, setPickerSlot] = useState<ScheduleCell | null>(null);

  const clearLocalEdits = () => { setLocalAdded([]); setLocalRemoved(new Set()); setDragRange(null); };

  return (
    <PlatformLayout role="admin">
      <div className="space-y-5 w-full">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-foreground">Teacher Availability</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage classes on any date. Past classes are gray and can still be edited or removed.</p>
          </div>
          <button
            onClick={() => { setAddModal(true); setCreateError(null); setNewName(""); setNewEmail(""); setNewPhone(""); setNewPass(""); setNewLanguages(["English"]); }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm shrink-0"
          >
            <UserPlus size={15} /> Add Teacher
          </button>
        </div>

        <details className="bg-card border border-border rounded-xl p-4">
          <summary className="cursor-pointer text-sm font-semibold">Disabled teachers ({disabledTeachers.length})</summary>
          <p className="text-sm text-muted-foreground mt-3">These teachers cannot sign in or receive new bookings. Their class history is preserved.</p>
          <div className="divide-y divide-border mt-3">
            {disabledTeachers.length === 0 && <p className="text-sm text-muted-foreground py-2">No disabled teachers.</p>}
            {disabledTeachers.map(teacher => (
              <div key={teacher.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="text-sm font-medium break-words">{teacher.displayName}</p><p className="text-xs text-muted-foreground break-all">{teacher.email}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => { setSelectedUid(teacher.uid); clearLocalEdits(); }}
                    className="h-9 px-3 rounded-md border border-border text-sm font-medium hover:bg-muted">
                    View calendar
                  </button>
                  <UserStatusAction user={teacher} onChanged={updated => {
                    setChangedTeachers(previous => ({ ...previous, [updated.uid]: Boolean(updated.disabled) }));
                    teachersApi.refetch();
                  }} />
                </div>
              </div>
            ))}
          </div>
        </details>

        {teachersApi.error && <p role="alert" className="text-sm text-destructive">{teachersApi.error}</p>}

        {/* Teacher selector */}
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center gap-2 mb-3">
            <Users size={15} className="text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Select Teacher</span>
            {selectedTeacher && (
              <span className="ml-auto text-xs text-muted-foreground">{teachers.length} teacher{teachers.length !== 1 ? "s" : ""}</span>
            )}
          </div>

          {teachersApi.loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" /> Loading teachers...
            </div>
          ) : !selectedTeacher && teachers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No teachers registered yet.</p>
          ) : (
            <div className="relative">
              {/* Trigger button */}
              <button
                onClick={() => { setSelectorOpen(o => !o); setTeacherSearch(""); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-input bg-background hover:bg-muted/40 transition-colors text-left"
              >
                {selectedTeacher ? (
                  <>
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                      <span className="text-primary-foreground text-xs font-bold">
                        {selectedTeacher.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{selectedTeacher.displayName}{selectedTeacher.disabled && <span className="ml-2 text-xs font-normal text-muted-foreground">Disabled</span>}</p>
                      <p className="text-xs text-muted-foreground truncate">{selectedTeacher.email}</p>
                    </div>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Choose a teacher…</span>
                )}
                <ChevronDown size={15} className={cn("text-muted-foreground shrink-0 transition-transform", selectorOpen && "rotate-180")} />
              </button>

              {/* Dropdown panel */}
              {selectorOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => { setSelectorOpen(false); setTeacherSearch(""); }} />
                  <div className="absolute top-full left-0 right-0 mt-1 z-30 bg-card border border-border rounded-xl shadow-lg overflow-hidden">
                  {/* Search */}
                  <div className="p-2 border-b border-border">
                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        autoFocus
                        value={teacherSearch}
                        onChange={e => setTeacherSearch(e.target.value)}
                        placeholder="Search teacher…"
                        className="w-full h-8 pl-8 pr-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                    </div>
                  </div>

                  {/* List */}
                  <div>
                    {filteredTeachers.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">No teachers match "{teacherSearch}"</p>
                    ) : (
                      pagedTeachers.map(t => {
                        const initials = t.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
                        const active   = activeUid === t.uid;
                        return (
                          <button
                            key={t.uid}
                            onClick={() => { setSelectedUid(t.uid); clearLocalEdits(); setSelectorOpen(false); setTeacherSearch(""); }}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors border-b border-border/50 last:border-0",
                              active ? "bg-primary/10 text-primary" : "hover:bg-muted/50"
                            )}
                          >
                            <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0", active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                              {initials}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className={cn("text-sm font-medium truncate", active ? "text-primary" : "text-foreground")}>{t.displayName}</p>
                              <p className="text-xs text-muted-foreground truncate">{t.email}</p>
                            </div>
                            {active && <div className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Pagination inside dropdown */}
                  {dropdownTotalPages > 1 && (
                    <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-muted/20">
                      <span className="text-[11px] text-muted-foreground">
                        {(dropdownPage - 1) * DROPDOWN_PAGE_SIZE + 1}–{Math.min(dropdownPage * DROPDOWN_PAGE_SIZE, filteredTeachers.length)} of {filteredTeachers.length}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={e => { e.stopPropagation(); setDropdownPage(p => Math.max(1, p - 1)); }}
                          disabled={dropdownPage === 1}
                          className="w-6 h-6 flex items-center justify-center rounded border border-border hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft size={12} />
                        </button>
                        <span className="text-[11px] text-muted-foreground px-1">
                          {dropdownPage} / {dropdownTotalPages}
                        </span>
                        <button
                          onClick={e => { e.stopPropagation(); setDropdownPage(p => Math.min(dropdownTotalPages, p + 1)); }}
                          disabled={dropdownPage === dropdownTotalPages}
                          className="w-6 h-6 flex items-center justify-center rounded border border-border hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronRight size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Add mode + week nav */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Drag range type:</span>
          {([
            { mode: "virtual" as AddMode,   label: "Virtual",    icon: Video,  color: "bg-blue-500 hover:bg-blue-600 text-white" },
            { mode: "in-person" as AddMode, label: "In-Person",  icon: MapPin, color: "bg-emerald-500 hover:bg-emerald-600 text-white" },
            { mode: "blocked" as AddMode,   label: "Block Time", icon: Ban,    color: "bg-muted hover:bg-muted/70 text-foreground border border-border" },
          ]).map(btn => (
            <button key={btn.mode}
              onClick={() => { setAddMode(addMode === btn.mode ? null : btn.mode); setDragRange(null); }}
              className={cn("inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all", btn.color, addMode === btn.mode ? "ring-2 ring-offset-1 ring-primary scale-[1.03]" : "opacity-80")}>
              <btn.icon size={13} />{btn.label}
              {addMode === btn.mode && <X size={11} className="ml-1" />}
            </button>
          ))}
          {addMode && (
            <span className="basis-full sm:basis-auto inline-flex items-center rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
              Drag mode active
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {(saving || slotsApi.refreshing) && <Loader2 size={16} className="animate-spin text-muted-foreground" />}
            <button
              aria-label="Previous week"
              onClick={() => { setWeekOffset(o => o - 1); clearLocalEdits(); }}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-border hover:bg-muted">
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs font-medium text-muted-foreground min-w-[130px] text-center">{formatWeekRange(weekStart)}</span>
            <button
              aria-label="Next week"
              onClick={() => { setWeekOffset(o => o + 1); clearLocalEdits(); }}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-border hover:bg-muted">
              <ChevronRight size={14} />
            </button>
            <button
              onClick={openTeacherDetails}
              disabled={!activeUid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card border border-border text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <UserRound size={13} /> Teacher Info
            </button>
            <button
              onClick={() => setRecurringModalOpen(true)}
              disabled={!activeUid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card border border-border text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Repeat size={13} /> Recurring
            </button>
            <button
              onClick={() => { setTimeOffModalOpen(true); setVacationOpen(false); }}
              disabled={!activeUid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card border border-border text-foreground hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CalendarOff size={13} /> Time Off
            </button>
            <button
              onClick={() => openAssignModal(null, null)}
              disabled={!activeUid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CalendarDays size={13} /> Assign Class
            </button>
          </div>
        </div>

        {/* Calendar — desktop */}
        <div className="hidden md:block bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">{selectedTeacher?.displayName ?? "—"}</span>
          </div>

          <div className="grid border-b border-border" style={{ gridTemplateColumns: "52px repeat(7, 1fr)" }}>
            <div className="h-11" />
            {DAYS.map((day, i) => {
              const colDate = colDates[i];
              const isToday = colDate.getTime() === today.getTime();
              return (
                <div key={day} className={cn("h-11 flex flex-col items-center justify-center border-l border-border", isToday && "bg-primary/5", colDate < today && "bg-muted/30")}>
                  <span className={cn("text-xs font-semibold", isToday ? "text-primary" : colDate < today ? "text-muted-foreground" : "text-foreground")}>{day}</span>
                  <span className={cn("text-[10px]", isToday ? "text-primary" : "text-muted-foreground")}>{formatDate(colDate)}</span>
                </div>
              );
            })}
          </div>

          {slotsApi.loading && !slotsApi.data ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "52px repeat(7, 1fr)", gridAutoRows: "40px" }}>
              {HOURS.map((hour, hi) => (
                <div
                  key={`label-${hi}`}
                  className={cn("flex items-center justify-end pr-2.5", hi !== HOURS.length - 1 && "border-b border-border")}
                  style={{ gridColumn: 1, gridRow: hi + 1 }}
                >
                  <span className="text-[10px] text-muted-foreground">{hour}</span>
                </div>
              ))}

              {DAYS.map((_, di) =>
                HOURS.map((hour, hi) => {
                  const key = `${di}-${hi}`;
                  const past = isPast(di, hi);
                  if (dayRuns.covered.has(key)) return null; // spanned over by an earlier run's block

                  const run = dayRuns.starts.get(key);
                  if (run) {
                    const cfg = slotConfig[run.type];
                    const isLast = hi + run.length - 1 === HOURS.length - 1;
                    const endLabel = hi + run.length < HOURS.length ? HOURS[hi + run.length] : "24:00";
                    return (
                      <div
                        key={key}
                        data-slot-cell={key}
                      aria-disabled={!activeUid}
                      title={past ? "Past class — click to manage" : undefined}
                        className={cn("border-l border-border p-1 flex items-center justify-center group select-none transition-colors", past ? "cursor-pointer bg-muted/20 hover:bg-muted/40" : "cursor-pointer hover:bg-muted/30", !isLast && "border-b border-border")}
                        style={{ gridColumn: di + 2, gridRow: `${hi + 1} / span ${run.length}` }}
                        onClick={() => void handleCell(di, hi)}
                      >
                        <div className={cn("w-full h-full rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium relative", past ? "bg-muted text-muted-foreground border border-border" : cfg.bg)}>
                          <span className="flex items-center gap-1">
                            {cfg.icon && <cfg.icon size={10} />}
                            <span className="truncate px-0.5">{cfg.label}</span>
                          </span>
                          {run.length > 1 && (
                            <span className="text-[9px] opacity-80">{hour}–{endLabel}</span>
                          )}
                          {run.length === 1 && (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void quickRemoveSlot(di, hi);
                              }}
                              className="absolute right-1 top-1 opacity-0 group-hover:opacity-100"
                              aria-label="Remove slot"
                            >
                              <X size={9} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const slot = getSlot(di, hi);
                  const cfg  = slot ? slotConfig[slot.type] : null;
                  const isRangePreview = !slot && dragCellKeys.has(scheduleCellKey(di, hi));
                  return (
                    <div
                      key={key}
                      data-slot-cell={key}
                      aria-disabled={!activeUid}
                      title={past ? "Past class — click to manage" : undefined}
                      className={cn(
                        "border-l border-border flex items-center justify-center p-1 transition-colors group select-none",
                        hi !== HOURS.length - 1 && "border-b border-border",
                        past ? "cursor-pointer bg-muted/20 hover:bg-muted/40" : addMode && !slot ? "cursor-crosshair hover:bg-muted/30" : "cursor-pointer hover:bg-muted/30",
                        isRangePreview && "bg-primary/10"
                      )}
                      style={{ gridColumn: di + 2, gridRow: hi + 1, touchAction: addMode ? "none" : undefined }}
                      onPointerDown={(event) => startDragSelection(event, di, hi)}
                      onClick={() => {
                        if (suppressNextCellClickRef.current) {
                          suppressNextCellClickRef.current = false;
                          return;
                        }
                        void handleCell(di, hi);
                      }}
                    >
                      {cfg ? (
                        <div className={cn("w-full h-8 rounded-md flex items-center justify-center gap-1 text-[10px] font-medium relative", past ? "bg-muted text-muted-foreground border border-border" : cfg.bg)}>
                          {cfg.icon && <cfg.icon size={10} />}
                          <span className="truncate px-0.5">
                            {slot?.student ? (studentNameById.get(slot.student) ?? "Student") : cfg.label}
                          </span>
                        </div>
                      ) : (
                        <div className={cn(
                          "w-full h-8 rounded-md flex items-center justify-center bg-primary/5 border border-primary/20 border-dashed",
                          isRangePreview ? "opacity-100 border-primary/50 bg-primary/10" : "opacity-0 group-hover:opacity-100"
                        )}>
                          {addMode
                            ? <Plus size={11} className="text-primary" />
                            : <CalendarDays size={11} className="text-primary" />
                          }
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Calendar — mobile day view */}
        <div className="md:hidden space-y-4">
          <div className="bg-card rounded-xl border border-border p-3">
            <p className="text-sm font-semibold text-foreground mb-2">{selectedTeacher?.displayName ?? "—"}</p>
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

          {slotsApi.loading && !slotsApi.data ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-5">
              {PERIODS.map((period) => (
                <div key={period.label}>
                  <div className="flex items-center gap-1.5 mb-2 text-sm font-semibold text-foreground">
                    <period.icon size={15} className="text-muted-foreground" />
                    {period.label}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {period.hourIndexes.map((hi) => {
                      const hour = HOURS[hi];
                      const slot = getSlot(mobileDay, hi);
                      const past = isPast(mobileDay, hi);
                      const cfg  = slot ? slotConfig[slot.type] : null;

                      return (
                        <button
                          key={hi}
                          disabled={!activeUid || saving}
                          onClick={() => handleCell(mobileDay, hi)}
                          className={cn(
                            "rounded-lg text-sm font-medium flex flex-col items-center justify-center gap-0.5 border transition-colors px-2",
                            cfg ? "h-12" : "h-11",
                            past ? "bg-muted text-muted-foreground border-border hover:bg-muted/70" : cfg
                              ? cn(cfg.bg, "border-transparent")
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
          )}
        </div>

      </div>

      {pickerSlot && <SlotTypePicker
        title="Add class or availability"
        description={`${DAYS[pickerSlot.day]} — ${HOURS[pickerSlot.hour]}`}
        hour={pickerSlot.hour} unrestricted allowBlock
        onChoose={async choice => {
          if (choice === "blocked") await addSlots([pickerSlot], "blocked", true);
          else if (choice !== "remove") { openAssignModal(pickerSlot.day, pickerSlot.hour); setAssignType(choice); }
        }}
        onClose={() => setPickerSlot(null)}
      />}

      {/* Confirm remove blocked time — mirrors the modal Virtual/In-Person cells open */}
      {confirmBlockedSlot && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <Ban size={18} className="text-destructive" />
              </div>
              <div>
                <h3 className="font-semibold text-foreground">Remove blocked time?</h3>
                <p className="text-xs text-muted-foreground mt-0.5">This action cannot be undone.</p>
              </div>
            </div>
            {confirmBlockedHours.length > 1 ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {DAYS[confirmBlockedSlot.day]} — this block covers {confirmBlockedHours.length} hours. Remove any to trim it, or remove them all.
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-lg border border-border bg-muted/30">
                  {confirmBlockedHours.map(h => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => handleRemoveConfirmBlockedHour(h)}
                      disabled={removingBlockedHour !== null}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-card border border-border text-xs font-medium hover:border-red-300 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                    >
                      {HOURS[h]}
                      {removingBlockedHour === h ? <Loader2 size={10} className="animate-spin" /> : <X size={10} />}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={closeConfirmBlocked}
                    disabled={removingBlockedHour !== null}
                    className="flex-1 h-10 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleRemoveAllConfirmedBlocked}
                    disabled={removingBlockedHour !== null}
                    className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    Remove all {confirmBlockedHours.length}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg bg-muted/50 border border-border px-4 py-3 text-sm text-foreground">
                  <span className="font-medium">Blocked</span> — {DAYS[confirmBlockedSlot.day]}, {HOURS[confirmBlockedSlot.hour]}
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={closeConfirmBlocked}
                    className="flex-1 h-10 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmRemoveBlocked}
                    className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
                  >
                    Yes, remove
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add Teacher Modal */}
      {addModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-foreground">Add Teacher</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Creates the account and emails the login details.</p>
              </div>
              <button onClick={() => setAddModal(false)} disabled={creating}><X size={18} className="text-muted-foreground" /></button>
            </div>

            {createError && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{createError}</p>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Full name</label>
                <input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="e.g. Carlos López"
                  disabled={creating}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  placeholder="teacher@example.com"
                  disabled={creating}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Phone</label>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={e => setNewPhone(e.target.value)}
                  placeholder="e.g. 555 123 4567"
                  disabled={creating}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    value={newPass}
                    onChange={e => setNewPass(e.target.value)}
                    placeholder="Min. 6 characters"
                    disabled={creating}
                    className="w-full h-10 px-3 pr-10 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                  />
                  <button type="button" onClick={() => setShowPass(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Languages taught</label>
                <div className="flex flex-wrap gap-2">
                  {languages.map(lang => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => toggleNewLanguage(lang)}
                      disabled={creating}
                      className={cn(
                        "px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-60",
                        newLanguages.includes(lang) ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/30 hover:bg-primary/5"
                      )}
                    >
                      {lang}
                    </button>
                  ))}
                  <AddLanguageButton
                    disabled={creating}
                    onAdded={(name) => { languagesApi.refetch(); setNewLanguages(prev => [...prev, name]); }}
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button onClick={() => setAddModal(false)} disabled={creating}
                className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={creating || !newName.trim() || !newEmail.trim() || !newPhone.trim() || newPass.length < 6 || newLanguages.length === 0}
                className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {creating ? <><Loader2 size={14} className="animate-spin" /> Creating…</> : <><UserPlus size={14} /> Create</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign modal */}
      {assignModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">{assignEditingSlot ? "Edit Slot" : "Assign Class"}</h2>
              <button onClick={closeAssignModal} disabled={assigning}><X size={18} className="text-muted-foreground" /></button>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">Teacher</label>
              <div className="h-9 px-3 rounded-lg border border-input bg-muted text-sm flex items-center text-muted-foreground">
                {selectedTeacher?.displayName ?? "—"}
              </div>
            </div>

            <div className="relative">
              <label className="text-xs font-medium text-foreground block mb-1.5">
                Student <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <button
                type="button"
                onClick={() => setStudentDropdownOpen(o => !o)}
                disabled={assigning}
                className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm flex items-center justify-between text-left disabled:opacity-60"
              >
                <span className={cn("truncate", !selectedStudent && "text-muted-foreground")}>
                  {selectedStudent?.displayName ?? "Select a student…"}
                </span>
                <ChevronDown size={14} className={cn("text-muted-foreground shrink-0 transition-transform", studentDropdownOpen && "rotate-180")} />
              </button>

              {studentDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setStudentDropdownOpen(false)} />
                  <div className="absolute top-full left-0 right-0 mt-1 z-50 bg-card border border-border rounded-xl shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-border">
                      <div className="relative">
                        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <input
                          autoFocus
                          value={studentSearch}
                          onChange={e => setStudentSearch(e.target.value)}
                          placeholder="Search student…"
                          className="w-full h-8 pl-8 pr-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                    </div>
                    <div className="max-h-48 overflow-y-auto">
                      {filteredStudents.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">No students match "{studentSearch}"</p>
                      ) : (
                        filteredStudents.map(s => (
                          <button
                            key={s.uid}
                            type="button"
                            onClick={() => { setAssignStudentUid(s.uid); setStudentDropdownOpen(false); setStudentSearch(""); }}
                            className={cn(
                              "w-full flex flex-col items-start px-3 py-2 text-left transition-colors border-b border-border/50 last:border-0",
                              assignStudentUid === s.uid ? "bg-primary/10" : "hover:bg-muted/50"
                            )}
                          >
                            <span className="text-sm font-medium text-foreground truncate">{s.displayName}</span>
                            <span className="text-xs text-muted-foreground truncate">{s.email}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Day</label>
                <select
                  value={assignDay ?? ""}
                  onChange={e => setAssignDay(e.target.value === "" ? null : Number(e.target.value))}
                  disabled={assigning}
                  className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                >
                  <option value="" disabled>Select day…</option>
                  {DAYS.map((day, i) => (
                    <option key={day} value={i}>{day}, {formatDate(colDates[i])}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">Time</label>
                <select
                  value={assignHour ?? ""}
                  onChange={e => setAssignHour(e.target.value === "" ? null : Number(e.target.value))}
                  disabled={assigning}
                  className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                >
                  <option value="" disabled>Select time…</option>
                  {HOURS.map((hour, i) => (
                    <option key={hour} value={i}>{hour}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">Type</label>
              <div className="flex gap-2">
                {(["virtual", "in-person"] as ClassType[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAssignType(t)}
                    disabled={assigning}
                    className={cn(
                      "flex-1 py-2 rounded-lg border text-xs font-medium transition-colors capitalize disabled:opacity-60",
                      assignType === t ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-primary/30 hover:bg-primary/5"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {assignEditingHours.length > 1 && (
              <div>
                <label className="text-xs font-medium text-foreground block mb-1.5">
                  This block covers {assignEditingHours.length} hours — remove any to trim it
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-lg border border-border bg-muted/30">
                  {assignEditingHours.map(h => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => handleRemoveRunHour(h)}
                      disabled={removingHour !== null || assigning}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-card border border-border text-xs font-medium hover:border-red-300 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                    >
                      {HOURS[h]}
                      {removingHour === h ? <Loader2 size={10} className="animate-spin" /> : <X size={10} />}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  Changing Type above and saving applies to all {assignEditingHours.length} hours at once.
                </p>
              </div>
            )}

            {assignError && (
              <div className="space-y-2">
                <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{assignError}</p>

              </div>
            )}

            {assignEditingSlot && (
              <button
                onClick={handleDeleteAssignedSlot}
                disabled={assigning || removingHour !== null}
                className="w-full h-9 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 transition-colors disabled:opacity-50"
              >
                {assignEditingHours.length > 1 ? `Remove all ${assignEditingHours.length} hours` : "Remove this slot"}
              </button>
            )}

            <div className="flex gap-2">
              <button onClick={closeAssignModal} disabled={assigning} className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">Cancel</button>
              <button
                onClick={handleAssignClass}
                disabled={assigning || assignDay === null || assignHour === null}
                className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {assigning
                  ? <><Loader2 size={14} className="animate-spin" /> Saving…</>
                  : assignStudentUid ? "Assign" : assignEditingSlot ? "Save Changes" : "Add Class"
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Info modal — profile view for the selected teacher, with an edit mode */}
      {teacherDetailsOpen && selectedTeacher && (() => {
        const initials = selectedTeacher.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
        const assignedStudents = students.filter(s => s.assignedTeacherId === selectedTeacher.uid);

        return (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl max-w-md w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center shrink-0">
                    <span className="text-primary-foreground font-bold">{initials}</span>
                  </div>
                  <div>
                    <h2 className="font-bold text-lg text-foreground">{selectedTeacher.displayName}</h2>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border bg-emerald-50 text-emerald-700 border-emerald-200">
                      {assignedStudents.length} student{assignedStudents.length !== 1 ? "s" : ""} assigned
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!teacherEditMode && (
                    <button
                      onClick={() => setTeacherEditMode(true)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      aria-label="Edit teacher info"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                  <button onClick={() => setTeacherDetailsOpen(false)}><X size={18} className="text-muted-foreground" /></button>
                </div>
              </div>

              {teacherEditMode ? (
                <div className="space-y-3 p-3 rounded-lg bg-muted/30">
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1.5">Full name</label>
                    <input
                      value={editTeacherName}
                      onChange={e => setEditTeacherName(e.target.value)}
                      disabled={savingTeacherEdit}
                      className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1.5">Phone</label>
                    <input
                      type="tel"
                      value={editTeacherPhone}
                      onChange={e => setEditTeacherPhone(e.target.value)}
                      placeholder="e.g. 555 123 4567"
                      disabled={savingTeacherEdit}
                      className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1.5">Languages</label>
                    <div className="flex flex-wrap gap-2">
                      {languages.map(lang => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => toggleEditTeacherLanguage(lang)}
                          disabled={savingTeacherEdit}
                          className={cn(
                            "px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-60",
                            editTeacherLanguages.includes(lang) ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:border-primary/30 hover:bg-primary/5"
                          )}
                        >
                          {lang}
                        </button>
                      ))}
                      <AddLanguageButton
                        disabled={savingTeacherEdit}
                        onAdded={(name) => { languagesApi.refetch(); setEditTeacherLanguages(prev => [...prev, name]); }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 p-3 rounded-lg bg-muted/30">
                  <div className="flex items-center gap-2 text-sm text-foreground">
                    <Mail size={14} className="text-muted-foreground shrink-0" /> {selectedTeacher.email}
                  </div>
                  <div className="flex items-center gap-2 text-sm text-foreground">
                    <Phone size={14} className="text-muted-foreground shrink-0" />
                    {selectedTeacher.phone || <span className="text-muted-foreground italic">No phone on file</span>}
                  </div>
                  <div className="flex items-start gap-2 text-sm text-foreground">
                    <LanguagesIcon size={14} className="text-muted-foreground shrink-0 mt-0.5" />
                    {(selectedTeacher.languages?.length ?? 0) > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {selectedTeacher.languages!.map(l => (
                          <span key={l} className="px-2 py-0.5 rounded-full bg-card border border-border text-xs">{l}</span>
                        ))}
                      </div>
                    ) : <span className="text-muted-foreground italic">No languages set</span>}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-foreground">
                  <Users size={13} className="text-muted-foreground" /> Assigned Students
                </div>
                {assignedStudents.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">No students assigned to this teacher.</p>
                ) : (
                  <div className="border border-border rounded-lg divide-y divide-border max-h-48 overflow-y-auto">
                    {assignedStudents.map(s => (
                      <div key={s.uid} className="px-3 py-2 text-xs">
                        <p className="text-foreground font-medium">{s.displayName}</p>
                        <p className="text-muted-foreground">{s.email}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!teacherEditMode && <UserStatusAction user={selectedTeacher} onChanged={updated => {
                setChangedTeachers(previous => ({ ...previous, [updated.uid]: Boolean(updated.disabled) }));
                setTeacherDetailsOpen(false);
                setSelectedUid(null);
                clearLocalEdits();
                teachersApi.refetch();
              }} />}
              {teacherEditMode ? (
                <div className="flex gap-2">
                  <button
                    onClick={() => setTeacherEditMode(false)}
                    disabled={savingTeacherEdit}
                    className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveTeacherEdit}
                    disabled={savingTeacherEdit || !editTeacherName.trim() || editTeacherLanguages.length === 0}
                    className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {savingTeacherEdit ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : "Save Changes"}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setTeacherDetailsOpen(false)}
                  className="w-full h-9 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Recurring Weekly Pattern modal */}
      {recurringModalOpen && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-foreground flex items-center gap-2">
                  <Repeat size={16} className="text-primary" /> Recurring Weekly Pattern
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Repeats every week, no end date — for {selectedTeacher?.displayName ?? "this teacher"}.
                </p>
              </div>
              <button onClick={closeRecurringModal}><X size={18} className="text-muted-foreground" /></button>
            </div>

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
                          onClick={() => setTemplatePicker({ day: recurringDay, hour: hi })}
                          className={cn(
                            "h-11 rounded-lg text-[11px] font-medium flex flex-col items-center justify-center gap-0.5 border transition-colors",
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
              Select a time, then choose its class type or remove it from the pattern. Applies to every future week automatically.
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

      {templatePicker && <SlotTypePicker
        title="Recurring class type"
        description={`${DAYS[templatePicker.day]} — ${HOURS[templatePicker.hour]}. Applies to future weeks; existing bookings stay unchanged.`}
        hour={templatePicker.hour} unrestricted
        allowRemove={!!getTemplateSlot(templatePicker.day, templatePicker.hour)}
        onChoose={saveTemplateSlot}
        onClose={() => setTemplatePicker(null)}
      />}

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

      {/* Class Details modal — opened by clicking an already-booked cell */}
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
                  <p className="text-sm font-medium text-foreground">
                    {classDetailsSlot.student ? (studentNameById.get(classDetailsSlot.student) ?? "Student") : "Student"}
                  </p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {classDetailsSlot.realType === "in-person" ? "In-Person" : "Virtual"} — {DAYS[classDetailsSlot.day]}, {HOURS[classDetailsSlot.hour]}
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

                {!classDetailsLoading && (!classDetailsBooking || classDetailsBooking.status === "cancelled") && (
                  <button disabled={cancellingClass} onClick={() => void handleRemoveOrphanSlot()}
                    className="w-full rounded-lg border border-destructive px-3 py-2 text-sm text-destructive disabled:opacity-50">
                    Remove unlinked slot
                  </button>
                )}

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
                    <p className="text-[11px] text-muted-foreground mt-1">Manual link only — no automatic Zoom/Teams integration yet.</p>
                  </div>
                )}

                <div>
                  <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                    <ArrowRightLeft size={12} /> Reassign to teacher
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={reassignToUid ?? ""}
                      onChange={(e) => setReassignToUid(e.target.value || null)}
                      disabled={reassigning || !classDetailsSlot.bookingId}
                      className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                    >
                      <option value="">Select teacher…</option>
                      {teachers.filter(t => t.uid !== activeUid).map(t => (
                        <option key={t.uid} value={t.uid}>{t.displayName}</option>
                      ))}
                    </select>
                    <button
                      onClick={handleReassignTeacher}
                      disabled={reassigning || !reassignToUid || !classDetailsSlot.bookingId}
                      className="px-3 h-9 rounded-lg border border-primary text-primary text-xs font-semibold hover:bg-primary/5 transition-colors disabled:opacity-50 shrink-0"
                    >
                      {reassigning ? <Loader2 size={13} className="animate-spin" /> : "Reassign"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">Moves this class to another teacher without cancelling it.</p>
                </div>

                <div className="pt-1 border-t border-border">
                  {!cancelClassOpen ? (
                    <button
                      onClick={() => {
                        setCancelRefundCredit(classDetailsBooking ? shouldRefundByDefault(classDetailsBooking) : true);
                        setCancelClassOpen(true);
                      }}
                      disabled={!classDetailsSlot.bookingId}
                      className="w-full h-9 mt-3 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 transition-colors disabled:opacity-50"
                    >
                      Cancel Class
                    </button>
                  ) : (
                    <div className="mt-3 space-y-3 p-3 rounded-lg bg-red-50 border border-red-200">
                      <p className="text-xs font-semibold text-red-700">Cancel this class? This can't be undone.</p>

                      {classDetailsBooking?.seriesId && (
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            { value: "single" as const, label: "Just this class" },
                            { value: "series" as const, label: "This and all future" },
                          ]).map(opt => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setCancelClassScope(opt.value)}
                              className={cn(
                                "py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors bg-white",
                                cancelClassScope === opt.value ? "border-red-400 text-red-700" : "border-border text-muted-foreground hover:border-red-200"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                      <div>
                        <p className="text-[11px] font-semibold text-red-700 mb-1.5">Refund credit?</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            { value: true, label: "Return credit" },
                            { value: false, label: "No refund" },
                          ]).map(opt => (
                            <button
                              key={opt.label}
                              type="button"
                              disabled={cancellingClass}
                              onClick={() => setCancelRefundCredit(opt.value)}
                              className={cn(
                                "py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors bg-white disabled:opacity-60",
                                cancelRefundCredit === opt.value
                                  ? "border-red-400 text-red-700"
                                  : "border-border text-muted-foreground hover:border-red-200"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <p className="text-[11px] text-red-700/80 mt-1">
                          {cancelRefundCredit
                            ? `Student receives ${classDetailsBooking?.creditCost ?? 1} credit back.`
                            : "Student balance stays unchanged."}
                        </p>
                      </div>

                      <input
                        value={cancelClassReason}
                        onChange={(e) => setCancelClassReason(e.target.value)}
                        placeholder="Reason (optional)"
                        disabled={cancellingClass}
                        className="w-full h-8 px-2.5 rounded-lg border border-red-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-red-300 disabled:opacity-60"
                      />

                      <div className="flex gap-2">
                        <button
                          onClick={() => setCancelClassOpen(false)}
                          disabled={cancellingClass}
                          className="flex-1 h-8 rounded-lg border border-border bg-white text-xs font-medium hover:bg-muted transition-colors disabled:opacity-50"
                        >
                          No, keep it
                        </button>
                        <button
                          onClick={handleCancelClass}
                          disabled={cancellingClass}
                          className="flex-1 h-8 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-1.5"
                        >
                          {cancellingClass ? <Loader2 size={12} className="animate-spin" /> : "Yes, cancel"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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

export default AdminTeachers;
