import { NextResponse } from 'next/server';
import { computeWeeklyWorkedHours, loadChecadorStateAsync } from '@/lib/stpsDb';

export async function GET(req: Request) {
  const state = await loadChecadorStateAsync();
  const url = new URL(req.url);
  const employeeId = url.searchParams.get('employeeId');

  const events = employeeId
    ? state.events.filter((e) => e.employeeId === employeeId)
    : state.events;

  const incidents = employeeId
    ? state.incidents.filter((i) => i.employeeId === employeeId)
    : state.incidents;

  const weeklyHoursByEmployee: Record<string, number> = {};
  for (const emp of state.employees) {
    weeklyHoursByEmployee[emp.id] = computeWeeklyWorkedHours(emp.id, state.events);
  }

  return NextResponse.json({
    employer: state.employer,
    branches: state.branches,
    employees: state.employees,
    events,
    incidents,
    weeklyHoursByEmployee,
  });
}
