import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminTeachers from "@/pages/platform/admin/AdminTeachers";
import TeacherAvailability from "@/pages/platform/teacher/TeacherAvailability";
import StudentCalendar from "@/pages/platform/student/StudentCalendar";
import { isScheduleSlotFinished } from "@/lib/scheduleTime";

const mocks = vi.hoisted(() => {
  const slots = [
    { dayIndex: 0, hourIndex: 0, type: "virtual", status: "available" },
    { dayIndex: 0, hourIndex: 1, type: "virtual", status: "available" },
    { dayIndex: 0, hourIndex: 3, type: "virtual", status: "booked", bookedBy: "student", bookingId: "past-booking" },
    { dayIndex: 2, hourIndex: 5, type: "virtual", status: "available" },
    { dayIndex: 2, hourIndex: 6, type: "virtual", status: "available" },
    { dayIndex: 4, hourIndex: 8, type: "virtual", status: "available" },
  ];
  return {
    availability: {
      getTeacherSlots: vi.fn().mockResolvedValue(slots), getMySlots: vi.fn().mockResolvedValue(slots),
      getTeacherTemplate: vi.fn().mockResolvedValue([]), getMyTemplate: vi.fn().mockResolvedValue([]),
      getTeacherBlockedPeriods: vi.fn().mockResolvedValue([]), getMyBlockedPeriods: vi.fn().mockResolvedValue([]),
      getGlobal: vi.fn().mockResolvedValue([]),
      adminSetSlot: vi.fn(), adminRemoveSlot: vi.fn(), adminBlockSlot: vi.fn(), setSlot: vi.fn(), removeSlot: vi.fn(), blockSlot: vi.fn(),
    },
    bookings: {
      getMyStudents: vi.fn().mockResolvedValue([{ uid: "student", displayName: "Student" }]),
      getByTeacher: vi.fn().mockResolvedValue([]), getTeacherBookings: vi.fn().mockResolvedValue([]),
      getMyBookings: vi.fn().mockResolvedValue([{ id: "past-booking", weekStart: "2026-10-12", dayIndex: 0, hourIndex: 3, type: "virtual", status: "confirmed" }]),
      adminCreate: vi.fn(),
    },
  };
});
vi.mock("@/components/platform/PlatformLayout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/services/availability.service", () => ({ availabilityService: mocks.availability }));
vi.mock("@/services/bookings.service", () => ({ bookingsService: mocks.bookings }));
vi.mock("@/services/users.service", () => ({ usersService: {
  getAll: vi.fn(async (role: string) => role === "teacher" ? [{ uid: "teacher", displayName: "Teacher", email: "teacher@example.com" }] : [{ uid: "student", displayName: "Student", email: "student@example.com" }]),
  getMe: vi.fn().mockResolvedValue({ assignedTeacherId: "teacher" }),
  getMyTeacher: vi.fn().mockResolvedValue({ displayName: "Teacher" }),
} }));
vi.mock("@/services/languages.service", () => ({ languagesService: { list: vi.fn().mockResolvedValue(["English"]) } }));
vi.mock("@/components/platform/AddLanguageButton", () => ({ AddLanguageButton: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 14, 12, 30));
});
afterEach(() => vi.useRealTimers());

for (const [role, Calendar] of [["teacher", TeacherAvailability]] as const) {
  it(`${role}: past availability, bookings and empty cells are gray and cannot open actions`, async () => {
    const { container } = render(<Calendar />);
    const cell = (key: string) => container.querySelector(`[data-slot-cell="${key}"]`) as HTMLElement;
    await waitFor(() => expect(cell("0-0")).toHaveTextContent("Virtual"));
    for (const key of ["0-0", "0-3", "0-10"]) {
      expect(cell(key)).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(cell(key));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: /Edit Slot|Class Details|Remove slot/ })).not.toBeInTheDocument();
      expect(within(cell(key)).queryByRole("button", { name: "Remove slot" })).not.toBeInTheDocument();
    }
    expect(cell("0-0").querySelector(".bg-muted")).toBeTruthy();
    expect(mocks.bookings.getByTeacher).not.toHaveBeenCalled();
    expect(mocks.bookings.getTeacherBookings).not.toHaveBeenCalled();
    fireEvent.click(cell("4-10"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it(`${role}: mobile buttons for a past day are disabled`, async () => {
    render(<Calendar />);
    await waitFor(() => expect(mocks.availability.getMySlots.mock.calls.length + mocks.availability.getTeacherSlots.mock.calls.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Mon 12" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "6:00 Virtual" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "9:00 Student" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "16:00" })).toBeDisabled();
  });
}

it("admin: a merged run is split at the boundary between finished and ongoing classes", async () => {
  const { container } = render(<AdminTeachers />);
  await waitFor(() => expect(container.querySelector('[data-slot-cell="2-5"]')).toHaveTextContent("Virtual"));
  expect(container.querySelector('[data-slot-cell="2-5"]')).toHaveAttribute("aria-disabled", "false");
  expect(container.querySelector('[data-slot-cell="2-5"] .bg-muted')).toBeTruthy();
  expect(container.querySelector('[data-slot-cell="2-6"]')).toHaveAttribute("aria-disabled", "false");
});

it("admin: the assignment form accepts a past date", async () => {
  render(<AdminTeachers />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Assign Class" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Assign Class" }));
  const [day, hour] = screen.getAllByRole("combobox");
  fireEvent.change(day, { target: { value: "0" } });
  fireEvent.change(hour, { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Add Class" }));
  await waitFor(() => expect(mocks.availability.adminSetSlot).toHaveBeenCalledWith("teacher", expect.objectContaining({ weekStart: "2026-10-12", dayIndex: 0, hourIndex: 0 })));
  expect(mocks.bookings.adminCreate).not.toHaveBeenCalled();
});

it("student: completed calendar classes cannot open the actions modal", async () => {
  render(<StudentCalendar />);
  fireEvent.click(await screen.findByText("Completed", { exact: true }));
  expect(screen.queryByRole("heading", { name: "Class Details" })).not.toBeInTheDocument();
});

describe("class end boundary", () => {
  it("keeps an ongoing class accessible and locks it exactly when it finishes", () => {
    const day = new Date(2026, 9, 14);
    expect(isScheduleSlotFinished(day, 6, new Date(2026, 9, 14, 12, 59).getTime())).toBe(false);
    expect(isScheduleSlotFinished(day, 6, new Date(2026, 9, 14, 13).getTime())).toBe(true);
  });
  it("handles the last class ending at midnight", () => {
    const day = new Date(2026, 9, 13);
    expect(isScheduleSlotFinished(day, 17, new Date(2026, 9, 14).getTime())).toBe(true);
  });
});


it("admin: past empty cells offer every class type, including 6:00 in-person", async () => {
  const { container } = render(<AdminTeachers />);
  await waitFor(() => expect(container.querySelector('[data-slot-cell="0-0"]')).toHaveTextContent("Virtual"));
  fireEvent.click(container.querySelector('[data-slot-cell="1-0"]')!);
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "In-Person" })).toBeEnabled();
});

it("admin: past availability opens for removal and booked cells open class details", async () => {
  const { container } = render(<AdminTeachers />);
  await waitFor(() => expect(container.querySelector('[data-slot-cell="0-0"]')).toHaveTextContent("Virtual"));
  fireEvent.click(container.querySelector('[data-slot-cell="0-0"]')!);
  expect(await screen.findByRole("heading", { name: "Edit Slot" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Remove all 2 hours" }));
  await waitFor(() => expect(mocks.availability.adminRemoveSlot).toHaveBeenCalledWith("teacher", "2026-10-12", 0, 0));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Edit Slot" })).not.toBeInTheDocument());
  fireEvent.click(container.querySelector('[data-slot-cell="0-3"]')!);
  expect(await screen.findByRole("heading", { name: "Class Details" })).toBeInTheDocument();
  expect(mocks.bookings.getByTeacher).toHaveBeenCalledWith("teacher");
});

it("admin: mobile past-day actions stay enabled", async () => {
  render(<AdminTeachers />);
  await waitFor(() => expect(mocks.availability.getTeacherSlots).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Mon 12" }));
  expect(screen.getByRole("button", { name: "6:00 Virtual" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "9:00 Student" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "16:00" })).toBeEnabled();
});
