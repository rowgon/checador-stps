import type { AttendanceEvent, Employee } from '@/types/checador';

export interface DayHoursPoint {
  dateStr: string;
  dayLabel: string;
  ordinaryHours: number;
  overtimeHours: number;
}

const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function getWeekDates(referenceDate: Date = new Date()): string[] {
  const dayOfWeek = (referenceDate.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(referenceDate);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(referenceDate.getDate() - dayOfWeek);

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

export function computeDayOrdinaryAndOvertime(
  dayEvents: AttendanceEvent[],
  dailyLimitHours: number,
  referenceNow?: Date
): { ordinaryHours: number; overtimeHours: number } {
  const sorted = [...dayEvents].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
  const entry = sorted.find((e) => e.eventType === 'entry');
  const overtimeStart = sorted.find((e) => e.eventType === 'overtime_start');
  const overtimeEnd = [...sorted].reverse().find((e) => e.eventType === 'overtime_bonus');

  let lunchMs = 0;
  const lunchStart = sorted.find((e) => e.eventType === 'lunch_start');
  const lunchEnd = sorted.find((e) => e.eventType === 'lunch_end');
  if (lunchStart && lunchEnd) {
    lunchMs = Math.max(
      0,
      new Date(lunchEnd.serverTimestamp).getTime() - new Date(lunchStart.serverTimestamp).getTime()
    );
  }

  let totalHours = 0;
  if (entry) {
    const exit = [...sorted]
      .reverse()
      .find((e) => e.eventType === 'exit' || e.eventType === 'overtime_bonus');
    const endMs = exit
      ? new Date(exit.serverTimestamp).getTime()
      : referenceNow
      ? referenceNow.getTime()
      : 0;
    if (endMs > 0) {
      totalHours = Math.max(
        0,
        (endMs - new Date(entry.serverTimestamp).getTime() - lunchMs) / 3600000
      );
    }
  }

  let overtimeHours = 0;
  if (overtimeStart && overtimeEnd) {
    overtimeHours = Math.max(
      0,
      (new Date(overtimeEnd.serverTimestamp).getTime() -
        new Date(overtimeStart.serverTimestamp).getTime()) /
        3600000
    );
  } else if (overtimeStart && referenceNow) {
    overtimeHours = Math.max(
      0,
      (referenceNow.getTime() - new Date(overtimeStart.serverTimestamp).getTime()) / 3600000
    );
  } else {
    overtimeHours = Math.max(0, totalHours - dailyLimitHours);
  }

  const ordinaryHours = Math.max(0, Math.min(totalHours - overtimeHours, dailyLimitHours));
  return {
    ordinaryHours: Number(ordinaryHours.toFixed(2)),
    overtimeHours: Number(overtimeHours.toFixed(2)),
  };
}

export function computeWorkerWeekSeries(
  employee: Employee,
  events: AttendanceEvent[],
  referenceDate: Date = new Date()
): DayHoursPoint[] {
  const weekDates = getWeekDates(referenceDate);
  const todayStr = referenceDate.toISOString().slice(0, 10);

  return weekDates.map((dateStr, idx) => {
    const dayEvts = events.filter(
      (e) => e.employeeId === employee.id && e.dateStr === dateStr
    );
    const { ordinaryHours, overtimeHours } = computeDayOrdinaryAndOvertime(
      dayEvts,
      employee.dailyLimitHours,
      dateStr === todayStr ? referenceDate : undefined
    );
    return {
      dateStr,
      dayLabel: DAY_LABELS[idx],
      ordinaryHours,
      overtimeHours,
    };
  });
}
