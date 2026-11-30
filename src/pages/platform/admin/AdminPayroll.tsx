import { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MapPin,
  Pencil,
  RotateCcw,
  Search,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { cn } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { PayrollClassRecord, payrollService, TeacherPayroll, WeekPayroll } from "@/services/payroll.service";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEK_KEYS = ["week1", "week2", "week3", "week4", "week5"] as const;
type WeekKey = typeof WEEK_KEYS[number];

const statusStyles: Record<string, string> = {
  confirmed: "bg-blue-50 text-blue-700 border-blue-100",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-100",
  cancelled: "bg-rose-50 text-rose-700 border-rose-100",
  rescheduled: "bg-amber-50 text-amber-700 border-amber-100",
  pending_teacher: "bg-slate-50 text-slate-700 border-slate-100",
};

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "T";
}

function formatLabel(value: string): string {
  return value.replace(/[-_]/g, " ");
}

function getWeek(record: TeacherPayroll, key: WeekKey) {
  return record[key] ?? { virtual: 0, inPerson: 0 };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const AdminPayroll = () => {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [teacherQuery, setTeacherQuery] = useState("");
  const [exporting, setExporting] = useState(false);

  const monthStr = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const payrollApi = useApi(() => payrollService.getMonth(monthStr), [monthStr]);
  const records: TeacherPayroll[] = useMemo(() => payrollApi.data ?? [], [payrollApi.data]);

  // Manual week override — click a week's cell to correct its counts by hand; a week
  // that's been overridden stops moving with new/changed bookings until reset.
  const [editTarget, setEditTarget] = useState<{ record: TeacherPayroll; week: WeekKey } | null>(null);
  const [editVirtual, setEditVirtual] = useState(0);
  const [editInPerson, setEditInPerson] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);
  const [resettingEdit, setResettingEdit] = useState(false);

  const openEdit = (record: TeacherPayroll, week: WeekKey) => {
    const w = getWeek(record, week);
    setEditTarget({ record, week });
    setEditVirtual(w.virtual);
    setEditInPerson(w.inPerson);
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await payrollService.update(monthStr, editTarget.record.teacherId, {
        [editTarget.week]: { virtual: editVirtual, inPerson: editInPerson },
      });
      toast.success("Week updated");
      payrollApi.refetch();
      setEditTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update payroll");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetEdit = async () => {
    if (!editTarget) return;
    setResettingEdit(true);
    try {
      await payrollService.resetWeek(monthStr, editTarget.record.teacherId, editTarget.week);
      toast.success("Reverted to auto-computed");
      payrollApi.refetch();
      setEditTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reset week");
    } finally {
      setResettingEdit(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const query = teacherQuery.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) => {
      const haystack = [
        record.teacherName,
        record.teacherEmail,
        record.teacherPhone,
        record.teacherId,
        ...(record.languages ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [records, teacherQuery]);

  const classRows = useMemo(
    () =>
      filteredRecords
        .flatMap((record) => record.classes ?? [])
        .sort(
          (a, b) =>
            a.classDate.localeCompare(b.classDate) ||
            a.hourIndex - b.hourIndex ||
            a.teacherName.localeCompare(b.teacherName),
        ),
    [filteredRecords],
  );

  const monthlyTotals = useMemo(
    () =>
      records.reduce(
        (acc, record) => {
          acc.virtual += record.totals?.virtual ?? 0;
          acc.inPerson += record.totals?.inPerson ?? 0;
          acc.payable += record.totals?.payable ?? 0;
          acc.allRecords += record.totals?.allRecords ?? 0;
          acc.cancelled += record.totals?.cancelled ?? 0;
          acc.rescheduled += record.totals?.rescheduled ?? 0;
          return acc;
        },
        { virtual: 0, inPerson: 0, payable: 0, allRecords: 0, cancelled: 0, rescheduled: 0 },
      ),
    [records],
  );

  const prevMonth = () => {
    if (monthIndex === 0) {
      setYear((y) => y - 1);
      setMonthIndex(11);
    } else {
      setMonthIndex((i) => i - 1);
    }
  };

  const nextMonth = () => {
    if (monthIndex === 11) {
      setYear((y) => y + 1);
      setMonthIndex(0);
    } else {
      setMonthIndex((i) => i + 1);
    }
  };

  const handleMonthChange = (value: string) => {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    const [nextYear, nextMonth] = value.split("-").map(Number);
    setYear(nextYear);
    setMonthIndex(nextMonth - 1);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      // exceljs is a heavy dependency — load it only when actually exporting instead of
      // bundling it into the page's initial load.
      const { buildPayrollWorkbookBlob } = await import("@/lib/payrollExcel");
      // Builds the workbook client-side from what's currently on screen — filteredRecords
      // / classRows already reflect the teacher search box, so a filtered export only
      // contains what's filtered, and an unfiltered one contains everything.
      const blob = await buildPayrollWorkbookBlob({
        monthLabel: `${MONTHS[monthIndex]} ${year}`,
        records: filteredRecords,
        classRows,
      });
      downloadBlob(blob, `payroll-${monthStr}.xlsx`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not export payroll");
    } finally {
      setExporting(false);
    }
  };

  return (
    <PlatformLayout role="admin">
      <div className="space-y-5 w-full">
        <div className="flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-foreground">Payroll</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Monthly teacher class records from bookings, including every teacher even when they have no classes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 bg-card rounded-lg border border-border p-1.5">
              <button
                onClick={prevMonth}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted transition-colors"
                aria-label="Previous month"
              >
                <ChevronLeft size={16} />
              </button>
              <label className="flex items-center gap-2 px-2">
                <CalendarDays size={15} className="text-muted-foreground" />
                <input
                  type="month"
                  value={monthStr}
                  onChange={(event) => handleMonthChange(event.target.value)}
                  className="h-8 bg-transparent text-sm font-semibold text-foreground focus:outline-none"
                />
              </label>
              <button
                onClick={nextMonth}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted transition-colors"
                aria-label="Next month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <button
              onClick={handleExportExcel}
              disabled={exporting || payrollApi.loading}
              className="inline-flex items-center gap-2 h-11 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              Export Excel
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="bg-card rounded-xl border border-border p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Teachers</p>
              <Users size={16} className="text-muted-foreground" />
            </div>
            <p className="text-2xl font-extrabold text-foreground mt-2">{records.length}</p>
            <p className="text-xs text-muted-foreground mt-1">total profiles</p>
          </div>

          <div className="bg-card rounded-xl border border-border p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payable classes</p>
              <CheckCircle2 size={16} className="text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-foreground mt-2">{monthlyTotals.payable}</p>
            <p className="text-xs text-muted-foreground mt-1">confirmed and completed</p>
          </div>

          <div className="bg-card rounded-xl border border-border p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Virtual</p>
              <Video size={16} className="text-blue-600" />
            </div>
            <p className="text-2xl font-extrabold text-blue-700 mt-2">{monthlyTotals.virtual}</p>
            <p className="text-xs text-muted-foreground mt-1">classes</p>
          </div>

          <div className="bg-card rounded-xl border border-border p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">In-Person</p>
              <MapPin size={16} className="text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-2">{monthlyTotals.inPerson}</p>
            <p className="text-xs text-muted-foreground mt-1">classes</p>
          </div>
        </div>

        <div className="bg-card rounded-xl border border-border p-3 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={teacherQuery}
              onChange={(event) => setTeacherQuery(event.target.value)}
              placeholder="Search teacher, email, phone, or language"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="px-2.5 py-1 rounded-full bg-muted">
              {filteredRecords.length} of {records.length} teachers
            </span>
            <span className="px-2.5 py-1 rounded-full bg-muted">
              {classRows.length} visible records
            </span>
            <span className="px-2.5 py-1 rounded-full bg-muted">
              {MONTHS[monthIndex]} {year}
            </span>
          </div>
        </div>

        <section className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Teacher Summary</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Weekly totals count confirmed and completed classes.</p>
            </div>
          </div>

          {payrollApi.loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-muted-foreground" />
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <p className="text-sm">No teachers match this search.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-muted/40 border-b border-border">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[260px] sticky left-0 bg-muted/40">
                      Teacher
                    </th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[180px]">
                      Languages
                    </th>
                    {WEEK_KEYS.map((week, index) => (
                      <th key={week} className="text-center px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[110px]">
                        Week {index + 1}
                      </th>
                    ))}
                    <th className="text-center px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[110px]">
                      Total
                    </th>
                    <th className="text-center px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[130px]">
                      Records
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((record, index) => {
                    const name = record.teacherName ?? record.teacherId;
                    const totalVirtual = record.totals?.virtual ?? 0;
                    const totalInPerson = record.totals?.inPerson ?? 0;
                    const allRecords = record.totals?.allRecords ?? 0;

                    return (
                      <tr key={record.teacherId} className={cn("border-b border-border hover:bg-muted/10 transition-colors", index % 2 !== 0 && "bg-muted/5")}>
                        <td className="px-4 py-3 sticky left-0 bg-card">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <span className="text-primary text-xs font-bold">{getInitials(name)}</span>
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">{name}</p>
                              <p className="text-xs text-muted-foreground truncate">{record.teacherEmail || record.teacherId}</p>
                              {record.teacherPhone && <p className="text-[11px] text-muted-foreground truncate">{record.teacherPhone}</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {(record.languages?.length ?? 0) > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {record.languages!.map((language) => (
                                <span key={language} className="px-2 py-0.5 rounded-full bg-muted text-[11px] text-foreground">
                                  {language}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">No languages</span>
                          )}
                        </td>
                        {WEEK_KEYS.map((week) => {
                          const value = getWeek(record, week);
                          return (
                            <td key={week} className="px-3 py-3 text-center">
                              <button
                                onClick={() => openEdit(record, week)}
                                className="inline-flex items-center justify-center gap-2 px-2 py-1 rounded-lg hover:bg-muted transition-colors group relative"
                                title="Click to edit this week"
                              >
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-700">
                                  <Video size={11} /> {value.virtual}
                                </span>
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                  <MapPin size={11} /> {value.inPerson}
                                </span>
                                {value.overridden && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Manually edited" />
                                )}
                                <Pencil size={10} className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-center">
                          <div className="inline-flex items-center gap-2">
                            <span className="text-sm font-bold text-blue-700">{totalVirtual}</span>
                            <span className="text-xs text-muted-foreground">/</span>
                            <span className="text-sm font-bold text-emerald-700">{totalInPerson}</span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">{totalVirtual + totalInPerson} payable</p>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {allRecords > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-emerald-100 bg-emerald-50 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 size={12} /> {allRecords}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                              <XCircle size={12} /> 0
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Class Records</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Complete monthly booking record for the visible teachers.</p>
            </div>
            <p className="text-xs text-muted-foreground">
              {monthlyTotals.cancelled} cancelled · {monthlyTotals.rescheduled} rescheduled
            </p>
          </div>

          {payrollApi.loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-muted-foreground" />
            </div>
          ) : classRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
              <p className="text-sm">No class records for this selection.</p>
              <p className="text-xs">Teachers still appear in the summary above.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-muted/40 border-b border-border">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[110px]">Date</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[90px]">Time</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[220px]">Teacher</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[220px]">Student</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[120px]">Type</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[110px]">Mode</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[130px]">Status</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[110px]">Recurring</th>
                    <th className="text-left px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide min-w-[180px]">Booking ID</th>
                  </tr>
                </thead>
                <tbody>
                  {classRows.map((record: PayrollClassRecord, index) => (
                    <tr key={record.bookingId} className={cn("border-b border-border hover:bg-muted/10 transition-colors", index % 2 !== 0 && "bg-muted/5")}>
                      <td className="px-4 py-3 font-medium text-foreground">{record.classDate}</td>
                      <td className="px-3 py-3 text-muted-foreground">{record.time}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-foreground truncate max-w-[190px]">{record.teacherName}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-foreground truncate max-w-[190px]">{record.studentName}</p>
                        {record.studentEmail && <p className="text-xs text-muted-foreground truncate max-w-[190px]">{record.studentEmail}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold",
                            record.type === "virtual" ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700",
                          )}
                        >
                          {record.type === "virtual" ? <Video size={12} /> : <MapPin size={12} />}
                          {formatLabel(record.type)}
                        </span>
                      </td>
                      <td className="px-3 py-3 capitalize text-muted-foreground">{formatLabel(record.mode)}</td>
                      <td className="px-3 py-3">
                        <span className={cn("inline-flex px-2.5 py-1 rounded-full border text-xs font-semibold capitalize", statusStyles[record.status] ?? "bg-muted text-muted-foreground border-border")}>
                          {formatLabel(record.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">{record.isRecurring ? "Yes" : "No"}</td>
                      <td className="px-3 py-3">
                        <code className="text-[11px] text-muted-foreground bg-muted rounded px-1.5 py-0.5">{record.bookingId}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Edit week modal — manual override, layered on top of the auto-computed count */}
      {editTarget && (() => {
        const weekLabel = `Week ${WEEK_KEYS.indexOf(editTarget.week) + 1}`;
        const isOverridden = !!getWeek(editTarget.record, editTarget.week).overridden;
        return (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-lg text-foreground">Edit {weekLabel}</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {editTarget.record.teacherName ?? editTarget.record.teacherId}
                  </p>
                </div>
                <button onClick={() => setEditTarget(null)} disabled={savingEdit || resettingEdit}>
                  <X size={18} className="text-muted-foreground" />
                </button>
              </div>

              {isOverridden && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  This week was manually edited — it won't update automatically as bookings change until reset.
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                    <Video size={12} className="text-blue-600" /> Virtual
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editVirtual}
                    onChange={(e) => setEditVirtual(Math.max(0, Number(e.target.value)))}
                    disabled={savingEdit || resettingEdit}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm text-center font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-foreground flex items-center gap-1.5 mb-1.5">
                    <MapPin size={12} className="text-emerald-600" /> In-Person
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editInPerson}
                    onChange={(e) => setEditInPerson(Math.max(0, Number(e.target.value)))}
                    disabled={savingEdit || resettingEdit}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background text-sm text-center font-semibold focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
                  />
                </div>
              </div>

              {isOverridden && (
                <button
                  onClick={handleResetEdit}
                  disabled={savingEdit || resettingEdit}
                  className="w-full h-9 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {resettingEdit ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                  Reset to auto-computed
                </button>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => setEditTarget(null)}
                  disabled={savingEdit || resettingEdit}
                  className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveEdit}
                  disabled={savingEdit || resettingEdit}
                  className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {savingEdit ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : "Save"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </PlatformLayout>
  );
};

export default AdminPayroll;
