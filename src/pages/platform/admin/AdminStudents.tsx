import { useState, useEffect } from "react";
import { Search, Plus, Minus, CreditCard, Users, X, AlertCircle, Loader2, UserCheck, ChevronDown, ChevronLeft, ChevronRight, UserPlus, Eye, EyeOff, KeyRound, Copy, Check, Phone, Mail, Languages as LanguagesIcon, History, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { toast } from "sonner";
import PlatformLayout from "@/components/platform/PlatformLayout";
import { AddLanguageButton } from "@/components/platform/AddLanguageButton";
import { cn, timestampToDate } from "@/lib/utils";
import { useApi } from "@/hooks/useApi";
import { usersService, User } from "@/services/users.service";
import { creditsService, CreditWallet } from "@/services/credits.service";
import { languagesService } from "@/services/languages.service";
import { UserStatusAction } from "@/components/platform/UserStatusAction";
import { LANGUAGES } from "@/lib/languages";

interface StudentRow {
  user: User;
  wallet: CreditWallet | null;
}

type ModalMode = "add" | "deduct";
interface CreditModal { row: StudentRow; mode: ModalMode; }

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof error.response === "object" &&
    error.response !== null &&
    "data" in error.response &&
    typeof error.response.data === "object" &&
    error.response.data !== null &&
    "message" in error.response.data &&
    typeof error.response.data.message === "string"
  ) {
    return error.response.data.message;
  }
  return fallback;
}

const AdminStudents = () => {
  const [showDisabled, setShowDisabled] = useState(false);
  const [changedUsers, setChangedUsers] = useState<Record<string, boolean>>({});
  const [search, setSearch]           = useState("");
  const [modal, setModal]             = useState<CreditModal | null>(null);
  const [amount, setAmount]           = useState(4);
  const [note, setNote]               = useState("");
  const [adjusting, setAdjusting]     = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Add student modal
  const [addModal, setAddModal]         = useState(false);
  const [newName, setNewName]           = useState("");
  const [newEmail, setNewEmail]         = useState("");
  const [newPhone, setNewPhone]         = useState("");
  const [newPass, setNewPass]           = useState("");
  const [showPass, setShowPass]         = useState(false);
  const [newLanguages, setNewLanguages] = useState<string[]>(["English"]);
  const [creating, setCreating]         = useState(false);
  const [createError, setCreateError]   = useState<string | null>(null);

  const toggleNewLanguage = (lang: string) => {
    setNewLanguages(prev => prev.includes(lang) ? prev.filter(l => l !== lang) : [...prev, lang]);
  };

  // Assign teacher modal
  const [assignModal, setAssignModal]   = useState<StudentRow | null>(null);
  const [assigning, setAssigning]       = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState<string | "">("");

  // Reset password
  const [resetTarget, setResetTarget]     = useState<StudentRow | null>(null);
  const [resetting, setResetting]         = useState(false);
  const [resetResult, setResetResult]     = useState<string | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState<boolean | null>(null);
  const [copiedReset, setCopiedReset]     = useState(false);

  // Student details — opened by clicking anywhere on a row
  const [detailsRow, setDetailsRow] = useState<StudentRow | null>(null);
  const historyApi = useApi(
    () => detailsRow ? creditsService.getHistory(detailsRow.user.uid) : Promise.resolve([]),
    [detailsRow?.user.uid],
  );

  const studentsApi = useApi<StudentRow[]>(async () => {
    const users = await usersService.getAll("student");
    const wallets = await Promise.all(
      users.map(u => creditsService.getWallet(u.uid).catch(() => null))
    );
    return users.map((u, i) => ({ user: u, wallet: wallets[i] }));
  });

  const teachersApi = useApi(() => usersService.getAll("teacher"));
  const teachers = teachersApi.data ?? [];

  // Admin-editable list (see AddLanguageButton) — falls back to the static defaults
  // while it loads so the picker isn't empty on first paint.
  const languagesApi = useApi(() => languagesService.list());
  const languages = languagesApi.data ?? LANGUAGES;

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const allRows = (studentsApi.data ?? []).map(row => ({ ...row, user: { ...row.user, disabled: changedUsers[row.user.uid] ?? row.user.disabled } }));
  const rows = allRows.filter(row => Boolean(row.user.disabled) === showDisabled);
  const filtered = rows.filter(r =>
    r.user.displayName.toLowerCase().includes(search.toLowerCase()) ||
    r.user.email.toLowerCase().includes(search.toLowerCase())
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated  = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset to page 1 when search changes
  useEffect(() => { setPage(1); }, [search, showDisabled]);

  const lowCredits = rows.filter(r => (r.wallet?.balance ?? 0) > 0 && (r.wallet?.balance ?? 0) <= 3).length;
  const noCredits  = rows.filter(r => (r.wallet?.balance ?? 0) === 0).length;

  const creditStatus = (w: CreditWallet | null): { label: string; color: string } => {
    if (!w) return { label: "No wallet", color: "bg-muted text-muted-foreground border-border" };
    if (w.balance === 0) return { label: "Expired", color: "bg-red-50 text-red-700 border-red-200" };
    if (w.balance <= 3)  return { label: "Low",     color: "bg-amber-50 text-amber-700 border-amber-200" };
    return { label: "Active", color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  };

  const getTeacherName = (uid: string | null | undefined) =>
    teachers.find(t => t.uid === uid)?.displayName ?? null;

  const handleAdjust = async () => {
    if (!modal) return;
    setAdjusting(true);
    setAdjustError(null);
    try {
      await creditsService.adjust(modal.row.user.uid, {
        type: modal.mode === "add" ? "credit" : "debit",
        amount,
        reason: note || (modal.mode === "add" ? "Admin credit adjustment" : "Admin deduction"),
      });
      studentsApi.refetch();
      setModal(null);
      setNote("");
    } catch (e: unknown) {
      setAdjustError(errorMessage(e, "Failed to adjust credits. Try again."));
    } finally {
      setAdjusting(false);
    }
  };

  const handleCreate = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await usersService.adminCreate({ displayName: newName.trim(), email: newEmail.trim(), phone: newPhone.trim(), password: newPass, role: "student", languages: newLanguages });
      if (created.emailSent) {
        toast.success(`Student "${newName.trim()}" created and email sent`);
      } else {
        toast.warning(`Student "${newName.trim()}" created, but email was not sent`);
      }
      studentsApi.refetch();
      setAddModal(false);
      setNewName(""); setNewEmail(""); setNewPhone(""); setNewPass(""); setNewLanguages(["English"]);
    } catch (e: unknown) {
      setCreateError(errorMessage(e, "Failed to create student"));
    } finally {
      setCreating(false);
    }
  };

  const openReset = (row: StudentRow) => {
    setResetTarget(row);
    setResetResult(null);
    setResetEmailSent(null);
    setCopiedReset(false);
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const { newPassword, emailSent } = await usersService.resetPassword(resetTarget.user.uid);
      setResetResult(newPassword);
      setResetEmailSent(emailSent);
      if (!emailSent) toast.warning("Password reset, but email was not sent");
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Could not reset password"));
    } finally {
      setResetting(false);
    }
  };

  const copyResetPassword = async () => {
    if (!resetResult) return;
    try {
      await navigator.clipboard.writeText(resetResult);
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 2000);
    } catch {
      toast.error("Could not copy — please copy it manually");
    }
  };

  const openAssign = (row: StudentRow) => {
    setAssignModal(row);
    setSelectedTeacher(row.user.assignedTeacherId ?? "");
  };

  const handleAssign = async () => {
    if (!assignModal) return;
    setAssigning(true);
    try {
      await usersService.assignTeacher(
        assignModal.user.uid,
        selectedTeacher === "" ? null : selectedTeacher,
      );
      toast.success(
        selectedTeacher
          ? `Teacher assigned to ${assignModal.user.displayName}`
          : `Teacher unassigned from ${assignModal.user.displayName}`
      );
      studentsApi.refetch();
      setAssignModal(null);
    } catch {
      toast.error("Could not assign teacher — please try again");
    } finally {
      setAssigning(false);
    }
  };

  const handleStatusChanged = (user: User) => {
    setChangedUsers(previous => ({ ...previous, [user.uid]: Boolean(user.disabled) }));
    setDetailsRow(null);
    studentsApi.refetch();
  };

  return (
    <PlatformLayout role="admin">
      <div className="space-y-5 w-full">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-foreground">Students & Credits</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage credit wallets and teacher assignments for all students.</p>
          </div>
          <button
            onClick={() => { setAddModal(true); setCreateError(null); setNewName(""); setNewEmail(""); setNewPhone(""); setNewPass(""); setNewLanguages(["English"]); }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
          >
            <UserPlus size={15} /> Add Student
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: "Total Students", value: studentsApi.loading ? "—" : rows.length,   icon: Users,       color: "text-primary bg-primary/10" },
            { label: "Low Credits",    value: studentsApi.loading ? "—" : lowCredits,     icon: AlertCircle, color: "text-amber-600 bg-amber-50" },
            { label: "Expired Plans",  value: studentsApi.loading ? "—" : noCredits,      icon: CreditCard,  color: "text-red-600 bg-red-50" },
          ].map((s) => (
            <div key={s.label} className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${s.color}`}>
                <s.icon size={17} />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Student account status">
          {[false, true].map(disabled => (
            <button key={String(disabled)} onClick={() => setShowDisabled(disabled)} aria-pressed={showDisabled === disabled}
              className={cn("rounded-lg px-4 py-2 text-sm font-semibold border transition-colors", showDisabled === disabled ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-muted")}>
              {disabled ? "Disabled students" : "Active students"} ({allRows.filter(row => Boolean(row.user.disabled) === disabled).length})
            </button>
          ))}
        </div>
        {showDisabled && <p className="text-sm text-muted-foreground">Disabled students cannot sign in. Their credits and history are preserved. Reactivate an account to restore access.</p>}
        {studentsApi.error && <p role="alert" className="text-sm text-destructive">{studentsApi.error}</p>}

        {/* Search */}
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search students..."
            className="w-full h-10 pl-9 pr-4 rounded-lg border border-input bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        {/* Table */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          {studentsApi.loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 size={24} className="animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              {rows.length === 0 ? (showDisabled ? "No disabled students." : "No active students.") : "No students match your search."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Student</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Teacher</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Credits</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Used</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginated.map(({ user: u, wallet: w }) => {
                    const status       = u.disabled ? { label: "Disabled", color: "bg-muted text-muted-foreground border-border" } : creditStatus(w);
                    const balance      = w?.balance ?? 0;
                    const total        = w?.totalPurchased ?? 0;
                    const used         = total - balance;
                    const initials     = u.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
                    const teacherName  = getTeacherName(u.assignedTeacherId);

                    return (
                      <tr
                        key={u.uid}
                        onClick={() => setDetailsRow({ user: u, wallet: w })}
                        className="hover:bg-muted/20 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <span className="text-primary text-xs font-bold">{initials}</span>
                            </div>
                            <div>
                              <p className="font-medium text-foreground">{u.displayName}</p>
                              <p className="text-xs text-muted-foreground">{u.email}</p>
                            </div>
                          </div>
                        </td>

                        {/* Assigned teacher */}
                        <td className="px-4 py-3 hidden md:table-cell">
                          {teacherName ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                              <UserCheck size={13} className="text-emerald-500 shrink-0" />
                              {teacherName}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Not assigned</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center">
                          {w ? (
                            <>
                              <div className="flex items-center justify-center gap-1">
                                <span className={`text-lg font-bold ${balance <= 3 ? "text-red-600" : balance <= 7 ? "text-amber-600" : "text-foreground"}`}>
                                  {balance}
                                </span>
                                <span className="text-xs text-muted-foreground">/ {total}</span>
                              </div>
                              <div className="w-20 mx-auto mt-1 bg-muted rounded-full h-1.5">
                                <div
                                  className={`h-1.5 rounded-full ${balance / Math.max(total, 1) > 0.5 ? "bg-emerald-500" : balance / Math.max(total, 1) > 0.2 ? "bg-amber-400" : "bg-red-500"}`}
                                  style={{ width: `${total > 0 ? (balance / total) * 100 : 0}%` }}
                                />
                              </div>
                            </>
                          ) : <span className="text-muted-foreground text-xs">—</span>}
                        </td>
                        <td className="px-4 py-3 text-center text-muted-foreground hidden md:table-cell">
                          {w ? used : "—"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${status.color}`}>
                            {status.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {!u.disabled && <>
                            <button
                              onClick={() => openAssign({ user: u, wallet: w })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium hover:bg-blue-100 transition-colors"
                            >
                              <UserCheck size={12} /> Assign
                            </button>
                            <button
                              onClick={() => { setModal({ row: { user: u, wallet: w }, mode: "add" }); setAmount(1); setNote(""); setAdjustError(null); }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium hover:bg-emerald-100 transition-colors"
                            >
                              <Plus size={12} /> Add
                            </button>
                            <button
                              onClick={() => { setModal({ row: { user: u, wallet: w }, mode: "deduct" }); setAmount(1); setNote(""); setAdjustError(null); }}
                              disabled={!w || balance === 0}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs font-medium hover:bg-red-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Minus size={12} /> Deduct
                            </button>
                            <button
                              onClick={() => openReset({ user: u, wallet: w })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-muted border border-border text-muted-foreground text-xs font-medium hover:bg-muted/70 hover:text-foreground transition-colors"
                            >
                              <KeyRound size={12} /> Reset
                            </button>
                            </>}
                            <UserStatusAction user={u} onChanged={handleStatusChanged} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/20">
                  <p className="text-xs text-muted-foreground">
                    Showing <span className="font-medium text-foreground">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)}</span> of <span className="font-medium text-foreground">{filtered.length}</span> students
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter(n => n === 1 || n === totalPages || Math.abs(n - page) <= 1)
                      .reduce<(number | "…")[]>((acc, n, idx, arr) => {
                        if (idx > 0 && n - (arr[idx - 1] as number) > 1) acc.push("…");
                        acc.push(n);
                        return acc;
                      }, [])
                      .map((item, i) =>
                        item === "…" ? (
                          <span key={`ellipsis-${i}`} className="w-8 h-8 flex items-center justify-center text-xs text-muted-foreground">…</span>
                        ) : (
                          <button
                            key={item}
                            onClick={() => setPage(item as number)}
                            className={cn(
                              "w-8 h-8 flex items-center justify-center rounded-lg text-xs font-medium transition-colors",
                              page === item
                                ? "bg-primary text-primary-foreground"
                                : "border border-border hover:bg-muted text-foreground"
                            )}
                          >
                            {item}
                          </button>
                        )
                      )}
                    <button
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="w-8 h-8 flex items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Student Modal */}
      {addModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg text-foreground">Add Student</h2>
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
                  placeholder="e.g. Ana García"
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
                  placeholder="student@example.com"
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
                <label className="text-xs font-medium text-foreground block mb-1.5">Languages</label>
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
                <p className="text-[11px] text-muted-foreground mt-1.5">Matches teachers who teach at least one of the same languages.</p>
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

      {/* Assign Teacher Modal */}
      {assignModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">Assign Teacher</h2>
              <button onClick={() => setAssignModal(null)} disabled={assigning}>
                <X size={18} className="text-muted-foreground" />
              </button>
            </div>

            {/* Student info */}
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-primary font-bold text-sm">
                  {assignModal.user.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">{assignModal.user.displayName}</p>
                <p className="text-xs text-muted-foreground">{assignModal.user.email}</p>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">Select teacher</label>
              <div className="relative">
                <select
                  value={selectedTeacher}
                  onChange={e => setSelectedTeacher(e.target.value)}
                  className="w-full h-10 pl-3 pr-8 rounded-lg border border-input bg-background text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="">— No teacher (unassign) —</option>
                  {teachers.filter(t => !t.disabled).map(t => (
                    <option key={t.uid} value={t.uid}>{t.displayName}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
              {teachers.length === 0 && (
                <p className="text-xs text-muted-foreground mt-1.5">No teachers registered yet.</p>
              )}
            </div>

            {selectedTeacher && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-100 flex items-center gap-2">
                <UserCheck size={14} className="text-blue-500 shrink-0" />
                <p className="text-xs text-blue-700">
                  <strong>{assignModal.user.displayName}</strong> will only see <strong>{getTeacherName(selectedTeacher)}'s</strong> availability when booking classes.
                </p>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setAssignModal(null)}
                disabled={assigning}
                className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAssign}
                disabled={assigning}
                className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {assigning ? <><Loader2 size={14} className="animate-spin" /> Saving...</> : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credit Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">
                {modal.mode === "add" ? "Add Credits" : "Deduct Credits"}
              </h2>
              <button onClick={() => setModal(null)} disabled={adjusting}><X size={18} className="text-muted-foreground" /></button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                <span className="text-primary font-bold text-sm">
                  {modal.row.user.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">{modal.row.user.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  Current balance: <strong>{modal.row.wallet?.balance ?? 0}</strong> credits
                </p>
              </div>
            </div>

            {adjustError && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">{adjustError}</p>
            )}

            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">
                {modal.mode === "add" ? "Credits to add" : "Credits to deduct"}
              </label>
              <div className="flex items-center gap-2">
                <button onClick={() => setAmount(Math.max(1, amount - 1))}
                  className="w-9 h-9 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors">
                  <Minus size={14} />
                </button>
                <input type="number" min={1} max={200} value={amount}
                  onChange={(e) => setAmount(Math.max(1, Number(e.target.value)))}
                  className="flex-1 h-9 text-center rounded-lg border border-input bg-background text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <button onClick={() => setAmount(amount + 1)}
                  className="w-9 h-9 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors">
                  <Plus size={14} />
                </button>
              </div>
              <div className="flex gap-2 mt-2">
                {[1, 4, 8].map(n => (
                  <button key={n} onClick={() => setAmount(n)}
                    className={cn("flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors",
                      amount === n ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted text-muted-foreground")}>
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1.5">Note (optional)</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={modal.mode === "add" ? "e.g. Payment received" : "e.g. Missed class"}
                className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            <div className="p-3 rounded-lg bg-muted/50 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">New balance</span>
              <span className={`text-lg font-bold ${modal.mode === "add" ? "text-emerald-600" : "text-red-600"}`}>
                {modal.mode === "add"
                  ? (modal.row.wallet?.balance ?? 0) + amount
                  : Math.max(0, (modal.row.wallet?.balance ?? 0) - amount)
                } credits
              </span>
            </div>

            <div className="flex gap-2">
              <button onClick={() => setModal(null)} disabled={adjusting}
                className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">
                Cancel
              </button>
              <button onClick={handleAdjust} disabled={adjusting}
                className={`flex-1 h-10 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-1 ${
                  modal.mode === "add" ? "bg-emerald-500 text-white" : "bg-destructive text-destructive-foreground"
                }`}>
                {adjusting
                  ? <><Loader2 size={14} className="animate-spin" /> Saving...</>
                  : modal.mode === "add"
                    ? <><Plus size={14} /> Add {amount} credits</>
                    : <><Minus size={14} /> Deduct {amount}</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl border border-border shadow-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-foreground">Reset Password</h2>
              <button onClick={() => setResetTarget(null)} disabled={resetting}><X size={18} className="text-muted-foreground" /></button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-primary font-bold text-sm">
                  {resetTarget.user.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">{resetTarget.user.displayName}</p>
                <p className="text-xs text-muted-foreground">{resetTarget.user.email}</p>
              </div>
            </div>

            {resetResult ? (
              <>
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-xs text-amber-700">
                    New password — <strong>save this now, it won't be shown again.</strong>{" "}
                    {resetEmailSent ? "It was also sent by email." : "Email was not sent; check mail config."}
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 h-9 px-3 rounded-lg border border-amber-300 bg-white text-sm font-mono flex items-center overflow-x-auto">
                      {resetResult}
                    </code>
                    <button
                      onClick={copyResetPassword}
                      className="w-9 h-9 shrink-0 rounded-lg border border-amber-300 bg-white flex items-center justify-center hover:bg-amber-50 transition-colors"
                      aria-label="Copy password"
                    >
                      {copiedReset ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} className="text-amber-700" />}
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => setResetTarget(null)}
                  className="w-full h-10 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
                >
                  Done
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  This immediately invalidates the student's current password, generates a new random one, and sends it by email.
                </p>
                <div className="flex gap-2">
                  <button onClick={() => setResetTarget(null)} disabled={resetting}
                    className="flex-1 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50">
                    Cancel
                  </button>
                  <button
                    onClick={handleResetPassword}
                    disabled={resetting}
                    className="flex-1 h-10 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {resetting ? <><Loader2 size={14} className="animate-spin" /> Resetting…</> : <><KeyRound size={14} /> Reset Password</>}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Student Details modal — opened by clicking anywhere on a row */}
      {detailsRow && (() => {
        const u = detailsRow.user;
        const w = detailsRow.wallet;
        const status = creditStatus(w);
        const balance = w?.balance ?? 0;
        const total = w?.totalPurchased ?? 0;
        const used = total - balance;
        const initials = u.displayName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();
        const teacherName = getTeacherName(u.assignedTeacherId);
        const languageList = u.languages?.length ? u.languages : (u.language ? [u.language] : []);

        return (
          <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
            <div className="bg-card rounded-2xl border border-border shadow-xl max-w-md w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-primary font-bold">{initials}</span>
                  </div>
                  <div>
                    <h2 className="font-bold text-lg text-foreground">{u.displayName}</h2>
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${status.color}`}>
                      {status.label}
                    </span>
                  </div>
                </div>
                <button onClick={() => setDetailsRow(null)}><X size={18} className="text-muted-foreground" /></button>
              </div>

              <div className="space-y-2 p-3 rounded-lg bg-muted/30">
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <Mail size={14} className="text-muted-foreground shrink-0" /> {u.email}
                </div>
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <Phone size={14} className="text-muted-foreground shrink-0" />
                  {u.phone || <span className="text-muted-foreground italic">No phone on file</span>}
                </div>
                <div className="flex items-start gap-2 text-sm text-foreground">
                  <LanguagesIcon size={14} className="text-muted-foreground shrink-0 mt-0.5" />
                  {languageList.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {languageList.map(l => (
                        <span key={l} className="px-2 py-0.5 rounded-full bg-card border border-border text-xs">{l}</span>
                      ))}
                    </div>
                  ) : <span className="text-muted-foreground italic">No language set</span>}
                </div>
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <UserCheck size={14} className="text-muted-foreground shrink-0" />
                  {teacherName ?? <span className="text-muted-foreground italic">No teacher assigned</span>}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-muted/50 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-lg font-bold text-foreground">{balance}</p>
                  <p className="text-[11px] text-muted-foreground">Balance</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-foreground">{used}</p>
                  <p className="text-[11px] text-muted-foreground">Used</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-foreground">{total}</p>
                  <p className="text-[11px] text-muted-foreground">Total</p>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-foreground">
                  <History size={13} className="text-muted-foreground" /> Recent Credit Activity
                </div>
                {historyApi.loading ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 size={18} className="animate-spin text-muted-foreground" />
                  </div>
                ) : (historyApi.data?.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">No credit activity yet.</p>
                ) : (
                  <div className="border border-border rounded-lg divide-y divide-border max-h-48 overflow-y-auto">
                    {historyApi.data!.slice(0, 10).map(tx => (
                      <div key={tx.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {tx.type === "credit"
                            ? <ArrowUpRight size={13} className="text-emerald-500 shrink-0" />
                            : <ArrowDownRight size={13} className="text-red-500 shrink-0" />}
                          <div className="min-w-0">
                            <p className="text-foreground font-medium truncate">{tx.reason}</p>
                            <p className="text-muted-foreground">{timestampToDate(tx.createdAt).toLocaleDateString()}</p>
                          </div>
                        </div>
                        <span className={cn("font-semibold shrink-0", tx.type === "credit" ? "text-emerald-600" : "text-red-600")}>
                          {tx.type === "credit" ? "+" : "-"}{tx.amount}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <UserStatusAction user={detailsRow.user} onChanged={handleStatusChanged} />
              <button
                onClick={() => setDetailsRow(null)}
                className="w-full h-9 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        );
      })()}
    </PlatformLayout>
  );
};

export default AdminStudents;
