import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface FirestoreTimestamp {
  _seconds: number;
  _nanoseconds: number;
}

// The backend sends Firestore Timestamps as-is; JSON.stringify on a Timestamp produces
// { _seconds, _nanoseconds } (the underscore-prefixed private fields), not { seconds }.
export function timestampToDate(ts: FirestoreTimestamp): Date {
  return new Date(ts._seconds * 1000);
}
