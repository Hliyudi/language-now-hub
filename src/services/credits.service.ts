import { api } from './api';
import type { FirestoreTimestamp } from '@/lib/utils';

export interface CreditWallet {
  userId: string;
  balance: number;
  totalPurchased: number;
  updatedAt: FirestoreTimestamp;
}

export interface CreditTransaction {
  id: string;
  type: 'credit' | 'debit';
  amount: number;
  balanceAfter: number;
  reason: string;
  bookingId?: string;
  performedBy: string;
  createdAt: FirestoreTimestamp;
}

export const creditsService = {
  // Student
  getMyWallet: () =>
    api.get<CreditWallet>('/credits/my').then((r) => r.data),

  getMyHistory: () =>
    api.get<CreditTransaction[]>('/credits/my/history').then((r) => r.data),

  // Admin
  getMonthlyUsage: (month: string) =>
    api.get<{ used: number; issued: number }>('/credits/admin/monthly-usage', { params: { month } }).then((r) => r.data),

  getLowBalanceWallets: (threshold = 3) =>
    api.get<CreditWallet[]>('/credits/admin/low-balance', { params: { threshold } }).then((r) => r.data),

  getWallet: (userId: string) =>
    api.get<CreditWallet>(`/credits/${userId}`).then((r) => r.data),

  getHistory: (userId: string) =>
    api.get<CreditTransaction[]>(`/credits/${userId}/history`).then((r) => r.data),

  adjust: (userId: string, body: { type: 'credit' | 'debit'; amount: number; reason: string; bookingId?: string }) =>
    api.post<CreditWallet>(`/credits/${userId}/adjust`, body).then((r) => r.data),

  initWallet: (userId: string) =>
    api.post<CreditWallet>(`/credits/${userId}/init`).then((r) => r.data),
};
