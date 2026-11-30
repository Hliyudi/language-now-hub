export interface ScheduleCell {
  day: number;
  hour: number;
}

export interface ScheduleRange {
  start: ScheduleCell;
  end: ScheduleCell;
}

export function scheduleCellKey(day: number, hour: number): string {
  return `${day}-${hour}`;
}

export function getScheduleRangeCells(range: ScheduleRange): ScheduleCell[] {
  const minDay = Math.min(range.start.day, range.end.day);
  const maxDay = Math.max(range.start.day, range.end.day);
  const minHour = Math.min(range.start.hour, range.end.hour);
  const maxHour = Math.max(range.start.hour, range.end.hour);
  const cells: ScheduleCell[] = [];

  for (let day = minDay; day <= maxDay; day += 1) {
    for (let hour = minHour; hour <= maxHour; hour += 1) {
      cells.push({ day, hour });
    }
  }

  return cells;
}
