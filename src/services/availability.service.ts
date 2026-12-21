import { api } from './api';

export type SlotType   = 'virtual' | 'in-person';
export type SlotStatus = 'available' | 'blocked' | 'booked';
export type SlotOrigin = 'template' | 'manual' | 'buffer';

export interface AvailabilitySlot {
  id: string;
  teacherId: string;
  weekStart: string;
  dayIndex: number;
  hourIndex: number;
  type: SlotType;
  status: SlotStatus;
  origin?: SlotOrigin;
  bookedBy?: string;
  bookingId?: string;
  blockedByBooking?: string | null;
}

export interface GlobalSlot {
  dayIndex: number;
  hourIndex: number;
  types: string[];
}

export interface TemplateSlot {
  teacherId: string;
  dayIndex: number;
  hourIndex: number;
  type: SlotType;
}

export interface BlockedPeriod {
  id: string;
  teacherId: string;
  from: string;
  to: string;
  reason?: string | null;
  createdBy: string;
}

export const availabilityService = {
  // Teacher
  getMySlots: (weekStart: string) =>
    api.get<AvailabilitySlot[]>(`/availability/my/${weekStart}`).then((r) => r.data),

  getAllMySlots: () =>
    api.get<AvailabilitySlot[]>('/availability/my').then((r) => r.data),

  setSlot: (body: { weekStart: string; dayIndex: number; hourIndex: number; type: SlotType }) =>
    api.post<AvailabilitySlot>('/availability/my', body).then((r) => r.data),

  removeSlot: (weekStart: string, dayIndex: number, hourIndex: number) =>
    api.delete(`/availability/my/${weekStart}/${dayIndex}/${hourIndex}`),

  // Teacher — block a one-off hour (no class type, just marks it unavailable)
  blockSlot: (body: { weekStart: string; dayIndex: number; hourIndex: number }) =>
    api.post<void>('/availability/my/block', body).then((r) => r.data),

  // Teacher — recurring weekly template (only editable Sat–Sun; enforced server-side)
  getMyTemplate: () =>
    api.get<TemplateSlot[]>('/availability/my/template').then((r) => r.data),

  setMyTemplateSlot: (body: { dayIndex: number; hourIndex: number; type: SlotType }) =>
    api.post<TemplateSlot>('/availability/my/template', body).then((r) => r.data),

  removeMyTemplateSlot: (dayIndex: number, hourIndex: number) =>
    api.delete(`/availability/my/template/${dayIndex}/${hourIndex}`),

  // Teacher — one-time vacation/leave blocks
  getMyBlockedPeriods: () =>
    api.get<BlockedPeriod[]>('/availability/my/blocked-periods').then((r) => r.data),

  blockMyPeriod: (body: { from: string; to: string; reason?: string }) =>
    api.post<BlockedPeriod>('/availability/my/blocked-periods', body).then((r) => r.data),

  unblockMyPeriod: (periodId: string) =>
    api.delete(`/availability/my/blocked-periods/${periodId}`),

  // Student — global view, no teacher names (server-side filtered by the student's own language)
  getGlobal: (weekStart: string, type?: SlotType) =>
    api.get<GlobalSlot[]>('/availability/global', { params: { weekStart, type } }).then((r) => r.data),

  // Student — only their assigned teacher's available slots
  getAssigned: (weekStart: string) =>
    api.get<GlobalSlot[]>(`/availability/assigned/${weekStart}`).then((r) => r.data),

  // Admin
  getMonthlyStats: (month: string) =>
    api.get<{ totalClasses: number; byTeacher: { teacherId: string; virtual: number; inPerson: number }[] }>(
      '/availability/admin/monthly-stats', { params: { month } }
    ).then((r) => r.data),

  getTeacherSlots: (teacherId: string, weekStart: string) =>
    api.get<AvailabilitySlot[]>(`/availability/teacher/${teacherId}/${weekStart}`).then((r) => r.data),

  // Admin scheduling bypasses notice, opening hours, travel and time off automatically.
  adminSetSlot: (teacherId: string, body: { weekStart: string; dayIndex: number; hourIndex: number; type: SlotType; override?: boolean }) =>
    api.post<AvailabilitySlot>(`/availability/teacher/${teacherId}`, body).then((r) => r.data),

  adminRemoveSlot: (teacherId: string, weekStart: string, dayIndex: number, hourIndex: number) =>
    api.delete(`/availability/teacher/${teacherId}/${weekStart}/${dayIndex}/${hourIndex}`),

  // Admin — block a one-off hour for any teacher (no class type)
  adminBlockSlot: (teacherId: string, body: { weekStart: string; dayIndex: number; hourIndex: number }) =>
    api.post<void>(`/availability/teacher/${teacherId}/block`, body).then((r) => r.data),

  // Admin — any teacher's recurring template (no weekend restriction)
  getTeacherTemplate: (teacherId: string) =>
    api.get<TemplateSlot[]>(`/availability/teacher/${teacherId}/template`).then((r) => r.data),

  adminSetTemplateSlot: (teacherId: string, body: { dayIndex: number; hourIndex: number; type: SlotType }) =>
    api.post<TemplateSlot>(`/availability/teacher/${teacherId}/template`, body).then((r) => r.data),

  adminRemoveTemplateSlot: (teacherId: string, dayIndex: number, hourIndex: number) =>
    api.delete(`/availability/teacher/${teacherId}/template/${dayIndex}/${hourIndex}`),

  // Admin — any teacher's vacation/leave blocks
  getTeacherBlockedPeriods: (teacherId: string) =>
    api.get<BlockedPeriod[]>(`/availability/teacher/${teacherId}/blocked-periods`).then((r) => r.data),

  adminBlockPeriod: (teacherId: string, body: { from: string; to: string; reason?: string }) =>
    api.post<BlockedPeriod>(`/availability/teacher/${teacherId}/blocked-periods`, body).then((r) => r.data),

  adminUnblockPeriod: (teacherId: string, periodId: string) =>
    api.delete(`/availability/teacher/${teacherId}/blocked-periods/${periodId}`),
};
