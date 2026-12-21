import { api } from './api';
import type { FirestoreTimestamp } from '@/lib/utils';

export type BookingMode   = 'fixed' | 'flexible';
export type ClassType     = 'virtual' | 'in-person';
export type BookingStatus = 'confirmed' | 'cancelled' | 'completed' | 'rescheduled' | 'pending_teacher';

export interface Booking {
  id: string;
  studentId: string;
  teacherId: string | null;
  weekStart: string;
  dayIndex: number;
  hourIndex: number;
  type: ClassType;
  mode: BookingMode;
  status: BookingStatus;
  rescheduleCount: number;
  creditCost: number;
  isRecurring?: boolean;
  seriesId?: string | null;
  meetingLink?: string | null;
  cancelReason?: string;
  refundCredit?: boolean;
  refundedCredits?: number;
  refundPolicy?: 'automatic' | 'admin_override';
  createdAt: FirestoreTimestamp;
}

export const bookingsService = {
  // Student
  create: (body: { weekStart: string; dayIndex: number; hourIndex: number; type: ClassType; mode: BookingMode; isRecurring?: boolean }) =>
    api.post<Booking>('/bookings', body).then((r) => r.data),

  getMyBookings: () =>
    api.get<Booking[]>('/bookings/my').then((r) => r.data),

  cancel: (id: string, reason?: string, scope?: 'single' | 'series') =>
    api.post(`/bookings/${id}/cancel`, { reason, scope }),

  reschedule: (id: string, body: { newWeekStart: string; newDayIndex: number; newHourIndex: number }) =>
    api.post<Booking>(`/bookings/${id}/reschedule`, body).then((r) => r.data),

  // Teacher or admin — manual meeting link (no Zoom/Teams API integration yet)
  setMeetingLink: (id: string, meetingLink: string) =>
    api.patch<Booking>(`/bookings/${id}/meeting-link`, { meetingLink }).then((r) => r.data),

  // Teacher
  getTeacherBookings: () =>
    api.get<Booking[]>('/bookings/teacher/my').then((r) => r.data),

  // Teacher — minimal {uid, displayName} for every student who's ever booked with them,
  // to resolve a name on the calendar instead of showing the raw studentId
  getMyStudents: () =>
    api.get<{ uid: string; displayName: string }[]>('/bookings/teacher/my/students').then((r) => r.data),

  // Admin
  adminCreate: (body: { studentId: string; teacherId: string; weekStart: string; dayIndex: number; hourIndex: number; type: ClassType; override?: boolean }) =>
    api.post<Booking>('/bookings/admin', body).then((r) => r.data),

  getMonthlyStats: (month: string) =>
    api.get<{ totalClasses: number; byTeacher: { teacherId: string; virtual: number; inPerson: number }[] }>(
      '/bookings/admin/monthly-stats', { params: { month } }
    ).then((r) => r.data),

  getByTeacher: (teacherId: string) =>
    api.get<Booking[]>(`/bookings/teacher/${teacherId}`).then((r) => r.data),

  getByStudent: (studentId: string) =>
    api.get<Booking[]>(`/bookings/student/${studentId}`).then((r) => r.data),

  assignTeacher: (bookingId: string, teacherId: string) =>
    api.patch<Booking>(`/bookings/${bookingId}/assign-teacher`, { teacherId }).then((r) => r.data),

  // Admin — move an already-confirmed booking to a different teacher without cancelling it
  reassignTeacher: (bookingId: string, newTeacherId: string) =>
    api.patch<Booking>(`/bookings/${bookingId}/reassign-teacher`, { newTeacherId }).then((r) => r.data),

  // Admin — cancel any student's booking on their behalf (no ownership check)
  adminCancel: (bookingId: string, body?: { reason?: string; scope?: "single" | "series"; refundCredit?: boolean }) =>
    api.post(`/bookings/${bookingId}/admin-cancel`, body ?? {}),
};
