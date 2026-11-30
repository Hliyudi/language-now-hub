import { api } from './api';

export interface WeekPayroll { virtual: number; inPerson: number; overridden?: boolean }
export interface PayrollTotals {
  virtual: number;
  inPerson: number;
  payable: number;
  allRecords: number;
  confirmed: number;
  completed: number;
  cancelled: number;
  rescheduled: number;
  pendingTeacher: number;
}

export interface PayrollClassRecord {
  bookingId: string;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  classDate: string;
  weekStart: string;
  dayIndex: number;
  hourIndex: number;
  time: string;
  type: 'virtual' | 'in-person';
  mode: string;
  status: string;
  isRecurring: boolean;
  meetingLink?: string | null;
  cancelReason?: string | null;
}

export interface TeacherPayroll {
  teacherId: string;
  teacherName?: string;
  teacherEmail?: string;
  teacherPhone?: string | null;
  languages?: string[];
  month: string;
  week1: WeekPayroll;
  week2: WeekPayroll;
  week3: WeekPayroll;
  week4: WeekPayroll;
  week5?: WeekPayroll;
  totals?: PayrollTotals;
  classes?: PayrollClassRecord[];
  updatedAt?: { seconds: number };
  updatedBy?: string;
}

export const payrollService = {
  getMonth: (month: string) =>
    api.get<TeacherPayroll[]>(`/payroll/${month}`).then((r) => r.data),

  getTeacher: (month: string, teacherId: string) =>
    api.get<TeacherPayroll>(`/payroll/${month}/${teacherId}`).then((r) => r.data),

  update: (month: string, teacherId: string, body: Partial<Record<'week1' | 'week2' | 'week3' | 'week4' | 'week5', { virtual?: number; inPerson?: number }>>) =>
    api.put<TeacherPayroll>(`/payroll/${month}/${teacherId}`, body).then((r) => r.data),

  // Reverts one week back to auto-computed from bookings
  resetWeek: (month: string, teacherId: string, week: 'week1' | 'week2' | 'week3' | 'week4' | 'week5') =>
    api.delete<TeacherPayroll>(`/payroll/${month}/${teacherId}/${week}`).then((r) => r.data),

  exportCsvUrl: (month: string) =>
    `${import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'}/payroll/${month}/export/csv`,

  exportExcel: (month: string) =>
    api.get<Blob>(`/payroll/${month}/export/xls`, { responseType: 'blob' }).then((r) => r.data),
};
