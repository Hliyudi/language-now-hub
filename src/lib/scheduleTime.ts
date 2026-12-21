// A class lasts one hour; keep an ongoing class accessible until it finishes.
export function isScheduleSlotFinished(date: Date, hourIndex: number, now = Date.now()): boolean {
  const end = new Date(date);
  end.setHours(7 + hourIndex, 0, 0, 0);
  return end.getTime() <= now;
}
