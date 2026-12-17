import { NextResponse } from 'next/server';
import { computeWeeklyWorkedHours, getChecadorDB } from '@/lib/stpsDb';

export async function GET(req: Request) {
  const db = getChecadorDB();
  const url = new URL(req.url);
  const employeeId = url.searchParams.get('employeeId');

  const events = employeeId
    ? db.events.filter((e) => e.employeeId === employeeId)
    : db.events;

  const incidents = employeeId
    ? db.incidents.filter((i) => i.employeeId === employeeId)
    : db.incidents;

  const weeklyHoursByEmployee: Record<string, number> = {};
  for (const emp of db.employees) {
    weeklyHoursByEmployee[emp.id] = computeWeeklyWorkedHours(emp.id, db.events);
  }

  return NextResponse.json({
    employer: db.employer,
    branches: db.branches,
    employees: db.employees,
    events,
    incidents,
    weeklyHoursByEmployee,
  });
}
