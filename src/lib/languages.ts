// The site's three course languages — used everywhere a language picker appears
// (student's "language to learn", teacher's "languages to teach"). Kept as a single
// source of truth because the backend matches these by exact string / array-contains,
// so any casing drift here would silently break student-teacher matching.
export const LANGUAGES = ['English', 'Mandarin', 'Spanish'] as const;
export type Language = (typeof LANGUAGES)[number];
