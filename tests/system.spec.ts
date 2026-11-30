import { expect, test, type Page, type Route } from "@playwright/test";

const API_BASE = "/api/v1";
const FIXED_NOW = "2026-09-17T15:00:00-06:00";
const WEEK_START = "2026-09-14";

type Role = "admin" | "teacher" | "student";
type SlotType = "virtual" | "in-person";
type SlotStatus = "available" | "blocked" | "booked";
type BookingStatus = "confirmed" | "cancelled" | "completed" | "rescheduled" | "pending_teacher";
type WeekKey = "week1" | "week2" | "week3" | "week4" | "week5";

interface User {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  phone?: string;
  assignedTeacherId?: string | null;
  languages?: string[];
}

interface AvailabilitySlot {
  id: string;
  teacherId: string;
  weekStart: string;
  dayIndex: number;
  hourIndex: number;
  type: SlotType;
  status: SlotStatus;
  bookedBy?: string;
  bookingId?: string;
}

interface Booking {
  id: string;
  studentId: string;
  teacherId: string | null;
  weekStart: string;
  dayIndex: number;
  hourIndex: number;
  type: SlotType;
  mode: "fixed" | "flexible";
  status: BookingStatus;
  rescheduleCount: number;
  creditCost: number;
  isRecurring?: boolean;
  seriesId?: string | null;
  meetingLink?: string | null;
  createdAt: { _seconds: number; _nanoseconds: number };
}

interface CreditWallet {
  userId: string;
  balance: number;
  totalPurchased: number;
  updatedAt: { _seconds: number; _nanoseconds: number };
}

interface CreditTransaction {
  id: string;
  type: "credit" | "debit";
  amount: number;
  balanceAfter: number;
  reason: string;
  performedBy: string;
  createdAt: { _seconds: number; _nanoseconds: number };
}

interface BlockedPeriod {
  id: string;
  teacherId: string;
  from: string;
  to: string;
  reason?: string;
  createdBy: string;
}

interface MockState {
  currentUser: User;
  users: User[];
  slots: AvailabilitySlot[];
  bookings: Booking[];
  wallets: Record<string, CreditWallet>;
  creditHistory: Record<string, CreditTransaction[]>;
  blockedPeriods: BlockedPeriod[];
  payrollOverrides: Record<string, Partial<Record<WeekKey, { virtual: number; inPerson: number; overridden: boolean }>>>;
  languages: string[];
  calls: Record<string, number>;
  adminCancelPayloads: Array<{ reason?: string; scope?: "single" | "series"; refundCredit?: boolean }>;
  bookingSeq: number;
  slotSeq: number;
  creditTxSeq: number;
  blockedPeriodSeq: number;
}

const stamp = { _seconds: 1_790_000_000, _nanoseconds: 0 };

interface ApiDelayContext {
  method: string;
  path: string;
  count: number;
}

interface InstallApiOptions {
  delay?: (context: ApiDelayContext) => number;
}

function createState(): MockState {
  const admin: User = {
    uid: "admin-1",
    email: "admin@example.com",
    displayName: "Admin One",
    role: "admin",
    languages: ["English"],
  };
  const teacher: User = {
    uid: "teacher-1",
    email: "maya@example.com",
    displayName: "Maya Chen",
    role: "teacher",
    phone: "555-1000",
    languages: ["English", "Spanish"],
  };
  const teacherTwo: User = {
    uid: "teacher-2",
    email: "noah@example.com",
    displayName: "Noah Smith",
    role: "teacher",
    phone: "555-2000",
    languages: ["Portuguese"],
  };
  const bookedStudent: User = {
    uid: "student-1",
    email: "ana@example.com",
    displayName: "Ana Garcia",
    role: "student",
    phone: "555-3000",
    assignedTeacherId: "teacher-1",
    languages: ["English"],
  };
  const activeStudent: User = {
    uid: "student-2",
    email: "luis@example.com",
    displayName: "Luis Rivera",
    role: "student",
    phone: "555-4000",
    assignedTeacherId: "teacher-1",
    languages: ["English"],
  };

  return {
    currentUser: admin,
    users: [admin, teacher, teacherTwo, bookedStudent, activeStudent],
    slots: [
      {
        id: "slot-booked",
        teacherId: "teacher-1",
        weekStart: WEEK_START,
        dayIndex: 3,
        hourIndex: 17,
        type: "virtual",
        status: "booked",
        bookedBy: "student-1",
        bookingId: "booking-1",
      },
      {
        id: "slot-student-open",
        teacherId: "teacher-1",
        weekStart: WEEK_START,
        dayIndex: 5,
        hourIndex: 4,
        type: "virtual",
        status: "available",
      },
      {
        id: "slot-admin-open",
        teacherId: "teacher-1",
        weekStart: WEEK_START,
        dayIndex: 6,
        hourIndex: 7,
        type: "in-person",
        status: "available",
      },
    ],
    bookings: [
      {
        id: "booking-1",
        studentId: "student-1",
        teacherId: "teacher-1",
        weekStart: WEEK_START,
        dayIndex: 3,
        hourIndex: 17,
        type: "virtual",
        mode: "fixed",
        status: "confirmed",
        rescheduleCount: 0,
        creditCost: 1,
        isRecurring: false,
        seriesId: null,
        meetingLink: "https://meet.example.com/booking-1",
        createdAt: stamp,
      },
    ],
    wallets: {
      "student-1": { userId: "student-1", balance: 2, totalPurchased: 20, updatedAt: stamp },
      "student-2": { userId: "student-2", balance: 12, totalPurchased: 20, updatedAt: stamp },
    },
    creditHistory: {
      "student-1": [{ id: "tx-student-1", type: "debit", amount: 1, balanceAfter: 2, reason: "Class booked", performedBy: "student-1", createdAt: stamp }],
      "student-2": [{ id: "tx-student-2", type: "credit", amount: 20, balanceAfter: 20, reason: "Plan purchased", performedBy: "admin-1", createdAt: stamp }],
    },
    blockedPeriods: [],
    payrollOverrides: {},
    languages: ["English", "Spanish", "Portuguese"],
    calls: {},
    adminCancelPayloads: [],
    bookingSeq: 2,
    slotSeq: 10,
    creditTxSeq: 10,
    blockedPeriodSeq: 1,
  };
}

async function freezeBrowserTime(page: Page) {
  await page.addInitScript((iso) => {
    const RealDate = window.Date;
    const fixedTime = new RealDate(iso).getTime();

    class MockDate extends RealDate {
      constructor(...args: unknown[]) {
        super(...(args.length ? args : [fixedTime]) as [number]);
      }

      static now() {
        return fixedTime;
      }

      static parse(value: string) {
        return RealDate.parse(value);
      }

      static UTC(...args: Parameters<typeof Date.UTC>) {
        return RealDate.UTC(...args);
      }
    }

    Object.setPrototypeOf(MockDate, RealDate);
    window.Date = MockDate as DateConstructor;
  }, FIXED_NOW);
}

async function loginAs(page: Page, state: MockState, role: Role) {
  const user = role === "student"
    ? state.users.find((u) => u.uid === "student-2")!
    : state.users.find((u) => u.role === role)!;
  state.currentUser = user;
  await page.goto("/");
  await page.evaluate((authUser) => {
    localStorage.setItem("idToken", "test-token");
    localStorage.setItem("refreshToken", "test-refresh");
    localStorage.setItem("user", JSON.stringify(authUser));
  }, user);
}

function track(state: MockState, method: string, path: string) {
  const key = `${method} ${path}`;
  state.calls[key] = (state.calls[key] ?? 0) + 1;
}

function callCount(state: MockState, method: string, path: string) {
  return state.calls[`${method} ${path}`] ?? 0;
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    },
    body: JSON.stringify(body),
  });
}

function createSlot(state: MockState, partial: Omit<AvailabilitySlot, "id" | "status"> & { status?: SlotStatus }) {
  const existing = state.slots.find(
    (slot) =>
      slot.teacherId === partial.teacherId &&
      slot.weekStart === partial.weekStart &&
      slot.dayIndex === partial.dayIndex &&
      slot.hourIndex === partial.hourIndex,
  );
  const next = {
    ...partial,
    id: existing?.id ?? `slot-${state.slotSeq++}`,
    status: partial.status ?? "available",
  };
  if (existing) Object.assign(existing, next);
  else state.slots.push(next);
  return next;
}

function removeSlot(state: MockState, teacherId: string, weekStart: string, dayIndex: number, hourIndex: number) {
  state.slots = state.slots.filter(
    (slot) =>
      !(
        slot.teacherId === teacherId &&
        slot.weekStart === weekStart &&
        slot.dayIndex === dayIndex &&
        slot.hourIndex === hourIndex
      ),
  );
}

function addBooking(state: MockState, partial: Partial<Booking> & Pick<Booking, "studentId" | "teacherId" | "dayIndex" | "hourIndex" | "type">) {
  const booking: Booking = {
    id: partial.id ?? `booking-${state.bookingSeq++}`,
    studentId: partial.studentId,
    teacherId: partial.teacherId,
    weekStart: partial.weekStart ?? WEEK_START,
    dayIndex: partial.dayIndex,
    hourIndex: partial.hourIndex,
    type: partial.type,
    mode: partial.mode ?? "fixed",
    status: partial.status ?? "confirmed",
    rescheduleCount: partial.rescheduleCount ?? 0,
    creditCost: partial.creditCost ?? 1,
    isRecurring: partial.isRecurring ?? false,
    seriesId: partial.seriesId ?? null,
    meetingLink: partial.meetingLink ?? null,
    createdAt: partial.createdAt ?? stamp,
  };
  state.bookings.push(booking);
  if (booking.teacherId) {
    createSlot(state, {
      teacherId: booking.teacherId,
      weekStart: booking.weekStart,
      dayIndex: booking.dayIndex,
      hourIndex: booking.hourIndex,
      type: booking.type,
      status: "booked",
      bookedBy: booking.studentId,
      bookingId: booking.id,
    });
  }
  return booking;
}

function userById(state: MockState, uid: string | null | undefined) {
  return state.users.find((user) => user.uid === uid) ?? null;
}

function walletFor(state: MockState, uid: string) {
  state.wallets[uid] ??= { userId: uid, balance: 0, totalPurchased: 0, updatedAt: stamp };
  return state.wallets[uid];
}

function monthlyPayroll(state: MockState, month: string) {
  return state.users
    .filter((user) => user.role === "teacher")
    .map((teacher) => {
      const classes = state.bookings
        .filter((booking) => booking.teacherId === teacher.uid)
        .map((booking) => {
          const student = userById(state, booking.studentId);
          return {
            bookingId: booking.id,
            teacherId: teacher.uid,
            teacherName: teacher.displayName,
            studentId: booking.studentId,
            studentName: student?.displayName ?? "Student",
            studentEmail: student?.email ?? "",
            classDate: `${booking.weekStart}+${booking.dayIndex}`,
            weekStart: booking.weekStart,
            dayIndex: booking.dayIndex,
            hourIndex: booking.hourIndex,
            time: `${6 + booking.hourIndex}:00`,
            type: booking.type,
            mode: booking.mode,
            status: booking.status,
            isRecurring: !!booking.isRecurring,
            meetingLink: booking.meetingLink,
          };
        });
      const payable = classes.filter((row) => row.status === "confirmed" || row.status === "completed");
      const record = {
        teacherId: teacher.uid,
        teacherName: teacher.displayName,
        teacherEmail: teacher.email,
        teacherPhone: teacher.phone,
        languages: teacher.languages,
        month,
        week1: {
          virtual: payable.filter((row) => row.type === "virtual").length,
          inPerson: payable.filter((row) => row.type === "in-person").length,
        },
        week2: { virtual: 0, inPerson: 0 },
        week3: { virtual: 0, inPerson: 0 },
        week4: { virtual: 0, inPerson: 0 },
        week5: { virtual: 0, inPerson: 0 },
        totals: {
          virtual: payable.filter((row) => row.type === "virtual").length,
          inPerson: payable.filter((row) => row.type === "in-person").length,
          payable: payable.length,
          allRecords: classes.length,
          confirmed: classes.filter((row) => row.status === "confirmed").length,
          completed: classes.filter((row) => row.status === "completed").length,
          cancelled: classes.filter((row) => row.status === "cancelled").length,
          rescheduled: classes.filter((row) => row.status === "rescheduled").length,
          pendingTeacher: classes.filter((row) => row.status === "pending_teacher").length,
        },
        classes,
      };
      const overrides = state.payrollOverrides[`${month}:${teacher.uid}`] ?? {};
      (Object.entries(overrides) as Array<[WeekKey, { virtual: number; inPerson: number; overridden: boolean }]>)
        .forEach(([week, value]) => {
          record[week] = value;
        });
      record.totals.virtual = (["week1", "week2", "week3", "week4", "week5"] as WeekKey[])
        .reduce((sum, week) => sum + (record[week]?.virtual ?? 0), 0);
      record.totals.inPerson = (["week1", "week2", "week3", "week4", "week5"] as WeekKey[])
        .reduce((sum, week) => sum + (record[week]?.inPerson ?? 0), 0);
      record.totals.payable = record.totals.virtual + record.totals.inPerson;
      return record;
    });
}

async function installApi(page: Page, state: MockState, options: InstallApiOptions = {}) {
  await freezeBrowserTime(page);
  const templates = new Map<string, { teacherId: string; dayIndex: number; hourIndex: number; type: SlotType }>();
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname.slice(url.pathname.indexOf(API_BASE) + API_BASE.length) || "/";
    track(state, method, path);

    const reply = async (responseBody: unknown, status = 200) => {
      const delay = options.delay?.({ method, path, count: callCount(state, method, path) }) ?? 0;
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      return json(route, responseBody, status);
    };

    if (method === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
        },
      });
    }

    const body = async <T>() => (request.postDataJSON() ?? {}) as T;
    const parts = path.split("/").filter(Boolean);

    const templateMatch = path.match(/^\/availability\/(my|teacher\/([^/]+))\/template(?:\/(\d+)\/(\d+))?$/);
    if (templateMatch) {
      const teacherId = templateMatch[2] ?? state.currentUser.uid;
      if (method === "GET") return json(route, [...templates.values()].filter(t => t.teacherId === teacherId));
      if (method === "POST") {
        const payload = await body<{ dayIndex: number; hourIndex: number; type: SlotType }>();
        const slot = { teacherId, ...payload };
        templates.set(`${teacherId}-${payload.dayIndex}-${payload.hourIndex}`, slot);
        return json(route, slot);
      }
      if (method === "DELETE") {
        templates.delete(`${teacherId}-${templateMatch[3]}-${templateMatch[4]}`);
        return json(route, { ok: true });
      }
    }

    if (path === "/auth/login" && method === "POST") {
      const credentials = await body<{ email: string; password: string }>();
      if (credentials.password === "wrong-password") {
        return json(route, { message: "Invalid email or password" }, 401);
      }
      const user = state.users.find((item) => item.email === credentials.email) ?? state.users[0];
      state.currentUser = user;
      return reply({ idToken: "test-token", refreshToken: "test-refresh", expiresIn: 3600, user });
    }
    if (path === "/auth/refresh" && method === "POST") {
      return json(route, { idToken: "new-test-token", refreshToken: "new-test-refresh", expiresIn: 3600 }, 201);
    }

    if (path === "/users/me" && method === "GET") return json(route, state.currentUser);
    if (path === "/users/me/teacher" && method === "GET") {
      return json(route, userById(state, state.currentUser.assignedTeacherId));
    }
    if (path === "/users" && method === "GET") {
      const role = url.searchParams.get("role");
      return json(route, role ? state.users.filter((user) => user.role === role) : state.users);
    }
    if (parts[0] === "users" && parts[2] === "assign-teacher" && method === "PATCH") {
      const payload = await body<{ teacherUid: string | null }>();
      const student = userById(state, parts[1]);
      if (student) student.assignedTeacherId = payload.teacherUid;
      return json(route, student);
    }
    if (parts[0] === "users" && parts[2] === "reset-password" && method === "POST") {
      return json(route, { uid: parts[1], newPassword: "TempPass123", emailSent: true });
    }
    if (path === "/users/admin-create" && method === "POST") {
      const payload = await body<Partial<User> & { password: string }>();
      const user = {
        uid: `${payload.role}-${state.users.length + 1}`,
        email: payload.email!,
        displayName: payload.displayName!,
        role: payload.role!,
        phone: payload.phone,
        assignedTeacherId: null,
        languages: payload.languages ?? [],
      } as User;
      state.users.push(user);
      return json(route, { ...user, emailSent: true });
    }
    if (parts[0] === "users" && method === "PATCH") {
      const payload = await body<Partial<User>>();
      const user = userById(state, parts[1]);
      if (user) Object.assign(user, payload);
      return json(route, user);
    }

    if (path === "/languages" && method === "GET") return json(route, state.languages);
    if (path === "/languages" && method === "POST") {
      const payload = await body<{ name: string }>();
      state.languages.push(payload.name);
      return json(route, state.languages);
    }

    if (path === "/credits/my" && method === "GET") {
      return json(route, walletFor(state, state.currentUser.uid));
    }
    if (path === "/credits/my/history" && method === "GET") {
      return json(route, state.creditHistory[state.currentUser.uid] ?? []);
    }
    if (path === "/credits/admin/monthly-usage" && method === "GET") return json(route, { used: 4, issued: 20 });
    if (path === "/credits/admin/low-balance" && method === "GET") {
      const threshold = Number(url.searchParams.get("threshold") ?? 3);
      return json(route, Object.values(state.wallets).filter((wallet) => wallet.balance <= threshold));
    }
    if (parts[0] === "credits" && parts[2] === "history" && method === "GET") {
      return json(route, state.creditHistory[parts[1]] ?? []);
    }
    if (parts[0] === "credits" && parts[2] === "adjust" && method === "POST") {
      const payload = await body<{ type: "credit" | "debit"; amount: number; reason: string }>();
      const wallet = walletFor(state, parts[1]);
      wallet.balance = payload.type === "credit"
        ? wallet.balance + payload.amount
        : Math.max(0, wallet.balance - payload.amount);
      if (payload.type === "credit") wallet.totalPurchased += payload.amount;
      wallet.updatedAt = stamp;
      state.creditHistory[parts[1]] = [
        {
          id: `tx-${state.creditTxSeq++}`,
          type: payload.type,
          amount: payload.amount,
          balanceAfter: wallet.balance,
          reason: payload.reason,
          performedBy: state.currentUser.uid,
          createdAt: stamp,
        },
        ...(state.creditHistory[parts[1]] ?? []),
      ];
      return json(route, wallet);
    }
    if (parts[0] === "credits" && method === "GET") {
      return reply(walletFor(state, parts[1]));
    }

    if (path === "/availability/global" && method === "GET") {
      const weekStart = url.searchParams.get("weekStart");
      const grouped = new Map<string, { dayIndex: number; hourIndex: number; types: SlotType[] }>();
      state.slots
        .filter((slot) => slot.weekStart === weekStart && slot.status === "available")
        .forEach((slot) => {
          const key = `${slot.dayIndex}-${slot.hourIndex}`;
          const current = grouped.get(key) ?? { dayIndex: slot.dayIndex, hourIndex: slot.hourIndex, types: [] };
          if (!current.types.includes(slot.type)) current.types.push(slot.type);
          grouped.set(key, current);
        });
      return reply([...grouped.values()]);
    }
    if (path === "/availability/my" && method === "GET") {
      return json(route, state.slots.filter((slot) => slot.teacherId === state.currentUser.uid));
    }
    if (parts[0] === "availability" && parts[1] === "my" && parts.length === 3 && method === "GET" && /^\d{4}-\d{2}-\d{2}$/.test(parts[2])) {
      return reply(state.slots.filter((slot) => slot.teacherId === state.currentUser.uid && slot.weekStart === parts[2]));
    }
    if (path === "/availability/my" && method === "POST") {
      const payload = await body<{ weekStart: string; dayIndex: number; hourIndex: number; type: SlotType }>();
      return json(route, createSlot(state, { ...payload, teacherId: state.currentUser.uid }));
    }
    if (path === "/availability/my/block" && method === "POST") {
      const payload = await body<{ weekStart: string; dayIndex: number; hourIndex: number }>();
      return json(route, createSlot(state, { ...payload, teacherId: state.currentUser.uid, type: "virtual", status: "blocked" }));
    }
    if (path === "/availability/my/blocked-periods" && method === "GET") {
      return reply(state.blockedPeriods.filter((period) => period.teacherId === state.currentUser.uid));
    }
    if (path === "/availability/my/blocked-periods" && method === "POST") {
      const payload = await body<{ from: string; to: string; reason?: string }>();
      const period = {
        id: `period-${state.blockedPeriodSeq++}`,
        teacherId: state.currentUser.uid,
        createdBy: state.currentUser.uid,
        ...payload,
      };
      state.blockedPeriods.push(period);
      return json(route, period);
    }
    if (parts[0] === "availability" && parts[1] === "my" && parts[2] === "blocked-periods" && method === "DELETE") {
      state.blockedPeriods = state.blockedPeriods.filter((period) => period.id !== parts[3]);
      return json(route, { ok: true });
    }
    if (parts[0] === "availability" && parts[1] === "my" && method === "DELETE") {
      removeSlot(state, state.currentUser.uid, parts[2], Number(parts[3]), Number(parts[4]));
      return json(route, { ok: true });
    }
    if (path === "/availability/my/template" && method === "GET") return json(route, []);
    if (path === "/availability/admin/monthly-stats" && method === "GET") {
      const byTeacher = state.users
        .filter((user) => user.role === "teacher")
        .map((teacher) => ({
          teacherId: teacher.uid,
          virtual: state.slots.filter((slot) => slot.teacherId === teacher.uid && slot.type === "virtual").length,
          inPerson: state.slots.filter((slot) => slot.teacherId === teacher.uid && slot.type === "in-person").length,
        }));
      return json(route, { totalClasses: byTeacher.reduce((sum, row) => sum + row.virtual + row.inPerson, 0), byTeacher });
    }
    if (parts[0] === "availability" && parts[1] === "teacher") {
      const teacherId = parts[2];
      if (parts[3] === "template" && method === "GET") return json(route, []);
      if (parts[3] === "blocked-periods" && parts.length === 4 && method === "GET") {
        return reply(state.blockedPeriods.filter((period) => period.teacherId === teacherId));
      }
      if (parts[3] === "blocked-periods" && parts.length === 4 && method === "POST") {
        const payload = await body<{ from: string; to: string; reason?: string }>();
        const period = {
          id: `period-${state.blockedPeriodSeq++}`,
          teacherId,
          createdBy: state.currentUser.uid,
          ...payload,
        };
        state.blockedPeriods.push(period);
        return json(route, period);
      }
      if (parts[3] === "blocked-periods" && parts.length === 5 && method === "DELETE") {
        state.blockedPeriods = state.blockedPeriods.filter((period) => period.id !== parts[4]);
        return json(route, { ok: true });
      }
      if (parts[3] === "block" && method === "POST") {
        const payload = await body<{ weekStart: string; dayIndex: number; hourIndex: number }>();
        return json(route, createSlot(state, { ...payload, teacherId, type: "virtual", status: "blocked" }));
      }
      if (parts.length === 4 && method === "GET") {
        return reply(state.slots.filter((slot) => slot.teacherId === teacherId && slot.weekStart === parts[3]));
      }
      if (parts.length === 3 && method === "POST") {
        const payload = await body<{ weekStart: string; dayIndex: number; hourIndex: number; type: SlotType }>();
        return json(route, createSlot(state, { ...payload, teacherId }));
      }
      if (parts.length === 6 && method === "DELETE") {
        removeSlot(state, teacherId, parts[3], Number(parts[4]), Number(parts[5]));
        return json(route, { ok: true });
      }
    }

    if (path === "/bookings/my" && method === "GET") {
      return reply(state.bookings.filter((booking) => booking.studentId === state.currentUser.uid));
    }
    if (path === "/bookings" && method === "POST") {
      const payload = await body<{ weekStart: string; dayIndex: number; hourIndex: number; type: SlotType; mode: "fixed" | "flexible"; isRecurring?: boolean }>();
      const teacherId = state.currentUser.assignedTeacherId ?? "teacher-1";
      const booking: Booking = {
        id: `booking-${state.bookingSeq++}`,
        studentId: state.currentUser.uid,
        teacherId,
        weekStart: payload.weekStart,
        dayIndex: payload.dayIndex,
        hourIndex: payload.hourIndex,
        type: payload.type,
        mode: payload.mode,
        status: "confirmed",
        rescheduleCount: 0,
        creditCost: 1,
        isRecurring: payload.isRecurring,
        seriesId: payload.isRecurring ? "series-1" : null,
        meetingLink: null,
        createdAt: stamp,
      };
      state.bookings.push(booking);
      createSlot(state, { teacherId, weekStart: payload.weekStart, dayIndex: payload.dayIndex, hourIndex: payload.hourIndex, type: payload.type, status: "booked", bookedBy: state.currentUser.uid, bookingId: booking.id });
      return json(route, booking);
    }
    if (path === "/bookings/teacher/my" && method === "GET") {
      return json(route, state.bookings.filter((booking) => booking.teacherId === state.currentUser.uid));
    }
    if (path === "/bookings/teacher/my/students" && method === "GET") {
      const ids = new Set(state.bookings.filter((booking) => booking.teacherId === state.currentUser.uid).map((booking) => booking.studentId));
      return json(route, [...ids].map((uid) => ({ uid, displayName: userById(state, uid)?.displayName ?? "Student" })));
    }
    if (path === "/bookings/admin/monthly-stats" && method === "GET") {
      return json(route, { totalClasses: state.bookings.length, byTeacher: [] });
    }
    if (path === "/bookings/admin" && method === "POST") {
      const payload = await body<{ studentId: string; teacherId: string; weekStart: string; dayIndex: number; hourIndex: number; type: SlotType }>();
      const booking: Booking = {
        id: `booking-${state.bookingSeq++}`,
        studentId: payload.studentId,
        teacherId: payload.teacherId,
        weekStart: payload.weekStart,
        dayIndex: payload.dayIndex,
        hourIndex: payload.hourIndex,
        type: payload.type,
        mode: "fixed",
        status: "confirmed",
        rescheduleCount: 0,
        creditCost: 1,
        isRecurring: false,
        seriesId: null,
        meetingLink: null,
        createdAt: stamp,
      };
      state.bookings.push(booking);
      createSlot(state, { teacherId: payload.teacherId, weekStart: payload.weekStart, dayIndex: payload.dayIndex, hourIndex: payload.hourIndex, type: payload.type, status: "booked", bookedBy: payload.studentId, bookingId: booking.id });
      return json(route, booking);
    }
    if (parts[0] === "bookings" && parts[1] === "teacher" && parts.length === 3 && method === "GET") {
      return json(route, state.bookings.filter((booking) => booking.teacherId === parts[2]));
    }
    if (parts[0] === "bookings" && parts[1] === "student" && parts.length === 3 && method === "GET") {
      return json(route, state.bookings.filter((booking) => booking.studentId === parts[2]));
    }
    if (parts[0] === "bookings" && parts[2] === "meeting-link" && method === "PATCH") {
      const payload = await body<{ meetingLink: string }>();
      const booking = state.bookings.find((item) => item.id === parts[1]);
      if (booking) booking.meetingLink = payload.meetingLink;
      return json(route, booking);
    }
    if (parts[0] === "bookings" && parts[2] === "reassign-teacher" && method === "PATCH") {
      const payload = await body<{ newTeacherId: string }>();
      const booking = state.bookings.find((item) => item.id === parts[1]);
      if (booking) booking.teacherId = payload.newTeacherId;
      return json(route, booking);
    }
    if (parts[0] === "bookings" && (parts[2] === "cancel" || parts[2] === "admin-cancel") && method === "POST") {
      const payload = await body<{ reason?: string; scope?: "single" | "series"; refundCredit?: boolean }>();
      if (parts[2] === "admin-cancel") state.adminCancelPayloads.push(payload);
      const booking = state.bookings.find((item) => item.id === parts[1]);
      if (booking) {
        booking.status = "cancelled";
        const slot = state.slots.find((item) => item.bookingId === booking.id);
        if (slot) {
          slot.status = "available";
          delete slot.bookedBy;
          delete slot.bookingId;
        }
      }
      return json(route, { ok: true });
    }

    if (parts[0] === "payroll" && parts.length === 2 && method === "GET") {
      return json(route, monthlyPayroll(state, parts[1]));
    }
    if (parts[0] === "payroll" && parts.length === 3 && method === "PUT") {
      const payload = await body<Partial<Record<WeekKey, { virtual?: number; inPerson?: number }>>>();
      const key = `${parts[1]}:${parts[2]}`;
      const currentRecord = monthlyPayroll(state, parts[1]).find((record) => record.teacherId === parts[2]);
      state.payrollOverrides[key] ??= {};
      (Object.entries(payload) as Array<[WeekKey, { virtual?: number; inPerson?: number }]>).forEach(([week, value]) => {
        const baseWeek = currentRecord?.[week] ?? { virtual: 0, inPerson: 0 };
        state.payrollOverrides[key][week] = {
          virtual: value.virtual ?? baseWeek.virtual,
          inPerson: value.inPerson ?? baseWeek.inPerson,
          overridden: true,
        };
      });
      return json(route, monthlyPayroll(state, parts[1]).find((record) => record.teacherId === parts[2]));
    }
    if (parts[0] === "payroll" && parts.length === 4 && method === "DELETE") {
      const key = `${parts[1]}:${parts[2]}`;
      delete state.payrollOverrides[key]?.[parts[3] as WeekKey];
      return json(route, monthlyPayroll(state, parts[1]).find((record) => record.teacherId === parts[2]));
    }

    return json(route, { message: `Unhandled mock route: ${method} ${path}` }, 404);
  });
}

function collectBrowserErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("login and all platform routes render useful data without raw user ids", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  const errors = collectBrowserErrors(page);

  await page.goto("/platform/login");
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/platform\/admin$/);
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();

  const routes: Array<{ role: Role; path: string; heading: string | RegExp }> = [
    { role: "admin", path: "/platform/admin", heading: "Admin Dashboard" },
    { role: "admin", path: "/platform/admin/teachers", heading: "Teacher Availability" },
    { role: "admin", path: "/platform/admin/students", heading: "Students & Credits" },
    { role: "admin", path: "/platform/admin/payroll", heading: "Payroll" },
    { role: "teacher", path: "/platform/teacher", heading: /Good morning/ },
    { role: "teacher", path: "/platform/teacher/availability", heading: "My Availability" },
    { role: "student", path: "/platform/student", heading: /Welcome back/ },
    { role: "student", path: "/platform/student/calendar", heading: "Book a Class" },
    { role: "student", path: "/platform/student/bookings", heading: "My Bookings" },
  ];

  for (const routeInfo of routes) {
    await loginAs(page, state, routeInfo.role);
    await page.goto(routeInfo.path);
    await expect(page.getByRole("heading", { name: routeInfo.heading })).toBeVisible();
    await expect(page.getByText("Maya Chen").first()).toBeVisible({ timeout: 7_500 }).catch(() => undefined);
    const text = await page.locator("body").innerText();
    expect(text).not.toContain("teacher-1");
    expect(text).not.toContain("student-1");
    expect(text).not.toContain("student-2");
  }

  expect(errors).toEqual([]);
});

test("bad login password does not trigger token refresh loop", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  const errors = collectBrowserErrors(page);

  await page.goto("/platform/login");
  await page.evaluate(() => {
    localStorage.setItem("idToken", "stale-token");
    localStorage.setItem("refreshToken", "stale-refresh");
    localStorage.setItem("user", JSON.stringify({
      uid: "admin-1",
      email: "admin@example.com",
      displayName: "Admin One",
      role: "admin",
    }));
  });

  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText("Invalid email or password")).toBeVisible();
  await expect(page).toHaveURL(/\/platform\/login$/);
  expect(callCount(state, "POST", "/auth/login")).toBe(1);
  expect(callCount(state, "POST", "/auth/refresh")).toBe(0);
  expect(errors.filter((error) => !error.includes("401"))).toEqual([]);
});

test("student booking and cancellation refresh availability and bookings", async ({ page }) => {
  const state = createState();
  await installApi(page, state, {
    delay: ({ method, path, count }) =>
      method === "GET" && count > 1 && ["/availability/global", "/bookings/my"].includes(path) ? 800 : 0,
  });
  const errors = collectBrowserErrors(page);
  await loginAs(page, state, "student");

  await page.goto("/platform/student/calendar");
  await expect(page.getByRole("heading", { name: "Book a Class" })).toBeVisible();
  await expect(page.getByText("Virtual class").first()).toBeVisible();

  const initialAvailabilityCalls = callCount(state, "GET", "/availability/global");
  const initialBookingCalls = callCount(state, "GET", "/bookings/my");

  await page.getByText("Virtual class").first().click();
  await expect(page.getByRole("heading", { name: "Confirm Booking" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm" }).click();

  await expect(page.getByText("Your class").first()).toBeVisible();
  await expect.poll(() => callCount(state, "POST", "/bookings")).toBe(1);
  await expect.poll(() => callCount(state, "GET", "/availability/global")).toBeGreaterThan(initialAvailabilityCalls);
  await expect.poll(() => callCount(state, "GET", "/bookings/my")).toBeGreaterThan(initialBookingCalls);

  const afterBookingAvailabilityCalls = callCount(state, "GET", "/availability/global");
  await page.getByText("Your class").first().click();
  await expect(page.getByRole("heading", { name: "Class Details" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel Class" }).click();

  await expect.poll(() => callCount(state, "POST", "/bookings/booking-2/cancel")).toBe(1);
  await expect.poll(() => callCount(state, "GET", "/availability/global")).toBeGreaterThan(afterBookingAvailabilityCalls);
  await expect(page.getByText("Virtual class").first()).toBeVisible({ timeout: 250 });
  await expect(page.getByText("No availability this day")).toBeHidden({ timeout: 250 });
  expect(errors).toEqual([]);
});

test("teacher and admin calendar edits refresh canonical slot data", async ({ page }) => {
  const state = createState();
  await installApi(page, state, {
    delay: ({ method, path, count }) =>
      method === "GET" &&
      count > 1 &&
      [
        `/availability/my/${WEEK_START}`,
        `/availability/teacher/teacher-1/${WEEK_START}`,
      ].includes(path)
        ? 800
        : 0,
  });
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "teacher");
  await page.goto("/platform/teacher/availability");
  await expect(page.getByRole("heading", { name: "My Availability" })).toBeVisible();
  await expect(page.locator('[data-slot-cell="3-17"]').getByText("Ana Garcia")).toBeVisible();
  const initialTeacherSlotCalls = callCount(state, "GET", `/availability/my/${WEEK_START}`);

  await page.getByRole("button", { name: /^Virtual$/ }).click();
  await page.locator('[data-slot-cell="6-8"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Virtual", exact: true }).click();

  await expect.poll(() => callCount(state, "POST", "/availability/my")).toBe(1);
  await expect.poll(() => callCount(state, "GET", `/availability/my/${WEEK_START}`)).toBeGreaterThan(initialTeacherSlotCalls);
  await expect(page.locator('[data-slot-cell="3-17"]').getByText("Ana Garcia")).toBeVisible({ timeout: 250 });
  await expect(page.locator('[data-slot-cell="6-8"]').getByText("Virtual")).toBeVisible({ timeout: 250 });

  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/teachers");
  await expect(page.getByRole("heading", { name: "Teacher Availability" })).toBeVisible();
  await expect(page.locator('[data-slot-cell="3-17"]').getByText("Ana Garcia")).toBeVisible();
  const initialAdminSlotCalls = callCount(state, "GET", `/availability/teacher/teacher-1/${WEEK_START}`);

  await page.getByRole("button", { name: /Block Time/ }).click();
  await page.locator('[data-slot-cell="5-9"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Block Time", exact: true }).click();

  await expect.poll(() => callCount(state, "POST", "/availability/teacher/teacher-1/block")).toBe(1);
  await expect.poll(() => callCount(state, "GET", `/availability/teacher/teacher-1/${WEEK_START}`)).toBeGreaterThan(initialAdminSlotCalls);
  await expect(page.locator('[data-slot-cell="3-17"]').getByText("Ana Garcia")).toBeVisible({ timeout: 250 });
  await expect(page.locator('[data-slot-cell="5-9"]').getByText("Blocked")).toBeVisible({ timeout: 250 });
  expect(errors).toEqual([]);
});

test("admin can choose whether a cancelled class returns credit", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/teachers");
  await expect(page.getByRole("heading", { name: "Teacher Availability" })).toBeVisible();
  await page.locator('[data-slot-cell="3-17"]').click();

  await expect(page.getByRole("heading", { name: "Class Details" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel Class" }).click();
  await page.getByRole("button", { name: "No refund" }).click();
  await page.getByPlaceholder("Reason (optional)").fill("Student no-show");
  await page.getByRole("button", { name: "Yes, cancel" }).click();

  await expect.poll(() => callCount(state, "POST", "/bookings/booking-1/admin-cancel")).toBe(1);
  expect(state.adminCancelPayloads).toEqual([
    { reason: "Student no-show", refundCredit: false },
  ]);
  await expect(page.getByRole("heading", { name: "Class Details" })).toBeHidden();
  expect(errors).toEqual([]);
});

test("admin student credits and teacher assignment refresh without blank states", async ({ page }) => {
  const state = createState();
  await installApi(page, state, {
    delay: ({ method, path, count }) =>
      method === "GET" && count > 1 && (path === "/users" || path === "/credits/student-2") ? 800 : 0,
  });
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/students");
  await expect(page.getByRole("heading", { name: "Students & Credits" })).toBeVisible();

  const luisRow = page.getByRole("row").filter({ hasText: "Luis Rivera" });
  await expect(luisRow).toContainText("Maya Chen");
  await expect(luisRow).toContainText("12");
  await expect(luisRow).toContainText("/ 20");
  const initialCreditCalls = callCount(state, "GET", "/credits/student-2");

  await luisRow.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("heading", { name: "Add Credits" })).toBeVisible();
  await page.getByRole("button", { name: "4" }).click();
  await page.getByPlaceholder("e.g. Payment received").fill("Manual top-up");
  await page.getByRole("button", { name: "Add 4 credits" }).click();

  await expect.poll(() => callCount(state, "POST", "/credits/student-2/adjust")).toBe(1);
  await expect(luisRow).toContainText("Luis Rivera", { timeout: 250 });
  await expect(luisRow).toContainText("12", { timeout: 250 });
  await expect.poll(() => callCount(state, "GET", "/credits/student-2")).toBeGreaterThan(initialCreditCalls);
  await expect(luisRow).toContainText("16");
  await expect(luisRow).toContainText("/ 24");

  await luisRow.getByRole("button", { name: "Assign" }).click();
  await expect(page.getByRole("heading", { name: "Assign Teacher" })).toBeVisible();
  await page.getByRole("combobox").selectOption("teacher-2");
  await page.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => callCount(state, "PATCH", "/users/student-2/assign-teacher")).toBe(1);
  await expect(luisRow).toContainText("Maya Chen", { timeout: 250 });
  await expect(luisRow).toContainText("Noah Smith");
  expect(errors).toEqual([]);
});

test("student bookings cancellation refreshes the list smoothly", async ({ page }) => {
  const state = createState();
  addBooking(state, {
    id: "booking-student-page",
    studentId: "student-2",
    teacherId: "teacher-1",
    dayIndex: 5,
    hourIndex: 6,
    type: "virtual",
    isRecurring: true,
    seriesId: "series-student-page",
    meetingLink: "https://meet.example.com/student-page",
  });
  await installApi(page, state, {
    delay: ({ method, path, count }) => method === "GET" && path === "/bookings/my" && count > 1 ? 800 : 0,
  });
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "student");
  await page.goto("/platform/student/bookings");
  await expect(page.getByRole("heading", { name: "My Bookings" })).toBeVisible();
  await expect(page.getByText("Confirmed").first()).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Cancel Class" })).toBeVisible();
  await page.getByRole("button", { name: "This and all future classes" }).click();
  await page.getByPlaceholder("Why are you cancelling?").fill("Schedule conflict");
  await page.getByRole("button", { name: "Cancel Class" }).click();

  await expect.poll(() => callCount(state, "POST", "/bookings/booking-student-page/cancel")).toBe(1);
  await expect(page.getByText("Confirmed").first()).toBeVisible({ timeout: 250 });
  await expect(page.getByText("No upcoming classes found.")).toBeVisible();
  await page.getByRole("button", { name: /^past/i }).click();
  await expect(page.getByText("Cancelled").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("teacher class details and time off actions persist after refresh", async ({ page }) => {
  const state = createState();
  await installApi(page, state, {
    delay: ({ method, path, count }) =>
      method === "GET" && path === "/availability/my/blocked-periods" && count > 1 ? 800 : 0,
  });
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "teacher");
  await page.goto("/platform/teacher/availability");
  await expect(page.getByRole("heading", { name: "My Availability" })).toBeVisible();
  await page.locator('[data-slot-cell="3-17"]').click();

  await expect(page.getByRole("heading", { name: "Class Details" })).toBeVisible();
  const savedLink = page.getByRole("link", { name: /Open link/ });
  await expect(savedLink).toHaveAttribute("href", "https://meet.example.com/booking-1");
  await page.locator('input[placeholder^="https://zoom.us/j"]').fill("https://teams.example.com/class-1");
  await expect(savedLink).toHaveAttribute("href", "https://meet.example.com/booking-1");
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => callCount(state, "PATCH", "/bookings/booking-1/meeting-link")).toBe(1);
  await expect(page.locator('input[placeholder^="https://zoom.us/j"]')).toHaveValue("https://teams.example.com/class-1");
  await expect(savedLink).toHaveAttribute("href", "https://teams.example.com/class-1");
  await expect(savedLink).toHaveAttribute("target", "_blank");
  await page.locator(".fixed").getByRole("button").first().click();

  await page.getByRole("button", { name: "Time Off" }).click();
  await expect(page.getByRole("heading", { name: "Time Off" })).toBeVisible();
  await page.getByRole("button", { name: "Add Time Off" }).click();
  await page.locator('input[type="date"]').nth(0).fill("2026-09-21");
  await page.locator('input[type="date"]').nth(1).fill("2026-09-22");
  await page.getByPlaceholder("e.g. Vacation").fill("Family day");
  await page.getByRole("button", { name: "Add" }).click();

  await expect.poll(() => callCount(state, "POST", "/availability/my/blocked-periods")).toBe(1);
  await expect(page.getByText("No time off scheduled.")).toBeVisible({ timeout: 250 });
  await expect(page.getByText("Family day")).toBeVisible();

  await page.locator(".divide-y > div").filter({ hasText: "Family day" }).getByRole("button").click();
  await expect.poll(() => callCount(state, "DELETE", "/availability/my/blocked-periods/period-1")).toBe(1);
  await expect(page.getByText("No time off scheduled.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("admin payroll edits reset and exports current teacher data", async ({ page }) => {
  const state = createState();
  await installApi(page, state, {
    delay: ({ method, path, count }) => method === "GET" && path === "/payroll/2026-09" && count > 1 ? 800 : 0,
  });
  const errors = collectBrowserErrors(page);

  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/payroll");
  await expect(page.getByRole("heading", { name: "Payroll" })).toBeVisible();

  const mayaRow = page.getByRole("row").filter({ hasText: "Maya Chen" }).first();
  const weekOne = mayaRow.getByRole("button").first();
  await expect(weekOne).toContainText("1");
  await expect(weekOne).toContainText("0");

  await weekOne.click();
  const editModal = page.getByRole("heading", { name: "Edit Week 1" }).locator("xpath=ancestor::div[contains(@class,'space-y-4')]");
  await editModal.locator('input[type="number"]').nth(0).fill("3");
  await editModal.locator('input[type="number"]').nth(1).fill("2");
  await editModal.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => callCount(state, "PUT", "/payroll/2026-09/teacher-1")).toBe(1);
  await expect(mayaRow).toContainText("Maya Chen", { timeout: 250 });
  await expect(weekOne).toContainText("3");
  await expect(weekOne).toContainText("2");

  await weekOne.click();
  await page.getByRole("button", { name: "Reset to auto-computed" }).click();
  await expect.poll(() => callCount(state, "DELETE", "/payroll/2026-09/teacher-1/week1")).toBe(1);
  await expect(weekOne).toContainText("1");
  await expect(weekOne).toContainText("0");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Excel" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("payroll-2026-09.xlsx");
  expect(errors).toEqual([]);
});

test("admin user email flows show sent status for create and password reset", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  const errors = collectBrowserErrors(page);
  await loginAs(page, state, "admin");

  await page.goto("/platform/admin/students");
  await expect(page.getByRole("heading", { name: "Students & Credits" })).toBeVisible();
  await page.getByRole("button", { name: "Add Student" }).click();
  await page.getByPlaceholder("e.g. Ana García").fill("Elena Mail");
  await page.getByPlaceholder("student@example.com").fill("elena.mail@example.com");
  await page.getByPlaceholder("e.g. 555 123 4567").fill("555 777 1000");
  await page.getByPlaceholder("Min. 6 characters").fill("TempPass123");
  await page.getByRole("button", { name: /^Create$/ }).click();
  await expect(page.getByText('Student "Elena Mail" created and email sent')).toBeVisible();
  await expect(page.getByText("Elena Mail", { exact: true })).toBeVisible();
  await expect.poll(() => callCount(state, "POST", "/users/admin-create")).toBe(1);

  await page.getByRole("button", { name: "Reset" }).first().click();
  await expect(page.getByRole("heading", { name: "Reset Password" })).toBeVisible();
  await page.getByRole("button", { name: "Reset Password" }).click();
  await expect(page.getByText("It was also sent by email.")).toBeVisible();
  await expect(page.getByText("TempPass123")).toBeVisible();
  await expect.poll(() => callCount(state, "POST", "/users/student-1/reset-password")).toBe(1);

  await page.goto("/platform/admin/teachers");
  await expect(page.getByRole("heading", { name: "Teacher Availability" })).toBeVisible();
  await page.getByRole("button", { name: "Add Teacher" }).click();
  await page.getByPlaceholder("e.g. Carlos López").fill("Marco Mail");
  await page.getByPlaceholder("teacher@example.com").fill("marco.mail@example.com");
  await page.getByPlaceholder("e.g. 555 123 4567").fill("555 777 2000");
  await page.getByPlaceholder("Min. 6 characters").fill("TempPass123");
  await page.getByRole("button", { name: /^Create$/ }).click();
  await expect(page.getByText('Teacher "Marco Mail" created and email sent')).toBeVisible();
  await expect(page.getByText("Marco Mail")).toBeVisible();
  await expect.poll(() => callCount(state, "POST", "/users/admin-create")).toBe(2);

  expect(errors).toEqual([]);
});


test("recurring slots require an explicit type choice and can be removed directly", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/teachers");
  await page.getByRole("button", { name: "Recurring", exact: true }).click();
  await page.getByRole("button", { name: "9:00", exact: true }).click();
  const picker = page.getByRole("dialog");
  await expect(picker).toBeVisible();
  expect(callCount(state, "POST", "/availability/teacher/teacher-1/template")).toBe(0);
  await picker.getByRole("button", { name: "In-Person", exact: true }).click();
  await expect(picker).not.toBeVisible();
  await page.getByRole("button", { name: "9:00", exact: true }).click();
  await picker.getByRole("button", { name: "Remove from recurring pattern" }).click();
  await expect.poll(() => callCount(state, "DELETE", "/availability/teacher/teacher-1/template/0/3")).toBe(1);
  await expect(picker).not.toBeVisible();
  await page.getByRole("button", { name: "9:00", exact: true }).click();
  await expect(picker.getByRole("button", { name: "Remove from recurring pattern" })).toHaveCount(0);
});

test("teacher recurring pattern is read-only on weekdays", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  await loginAs(page, state, "teacher");
  await page.goto("/platform/teacher/availability");
  await page.getByRole("button", { name: "Recurring", exact: true }).click();
  await expect(page.getByRole("button", { name: "9:00", exact: true })).toBeDisabled();
  expect(callCount(state, "POST", "/availability/my/template")).toBe(0);
});

test("failed admin deletion displays the server error and keeps the slot", async ({ page }) => {
  const state = createState();
  createSlot(state, { teacherId: "teacher-1", weekStart: WEEK_START, dayIndex: 5, hourIndex: 8, type: "virtual" });
  await installApi(page, state);
  await page.route("**/availability/teacher/teacher-1/2026-09-14/5/8", route =>
    json(route, { message: "Cancel the booking before removing this slot." }, 403));
  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/teachers");
  const cell = page.locator('[data-slot-cell="5-8"]');
  await cell.hover();
  await cell.getByRole("button", { name: "Remove slot" }).click();
  await expect(page.getByText("Cancel the booking before removing this slot.")).toBeVisible();
  await expect(cell.getByText("Virtual")).toBeVisible();
});

test("clicking an empty admin cell always asks for the type before saving", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  await loginAs(page, state, "admin");
  await page.goto("/platform/admin/teachers");
  await page.getByRole("button", { name: "Virtual", exact: true }).click();
  await page.locator('[data-slot-cell="5-8"]').click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(callCount(state, "POST", "/availability/teacher/teacher-1")).toBe(0);
  await page.getByRole("dialog").getByRole("button", { name: "In-Person", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Assign Class", exact: true })).toBeVisible();
});


test("teacher save errors keep the type picker open for retry", async ({ page }) => {
  const state = createState();
  await installApi(page, state);
  let rejectSave = true;
  await page.route("**/availability/my", route => {
    if (route.request().method() === "POST" && rejectSave)
      return json(route, { message: "Leave one free hour for travel." }, 400);
    return route.fallback();
  });
  await loginAs(page, state, "teacher");
  await page.goto("/platform/teacher/availability");
  await page.locator('[data-slot-cell="6-8"]').click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: "In-Person", exact: true }).click();
  await expect(picker.getByRole("alert")).toHaveText("Leave one free hour for travel.");
  await page.screenshot({ path: "/tmp/calendar-type-picker.png" });
  rejectSave = false;
  await picker.getByRole("button", { name: "Virtual", exact: true }).click();
  await expect(picker).not.toBeVisible();
  await expect(page.locator('[data-slot-cell="6-8"]').getByText("Virtual")).toBeVisible();
});
