import { NextResponse } from 'next/server';
import { getChecadorDB, saveChecadorDB } from '@/lib/stpsDb';
import type { Employee, EmployerInfo, WorkScheme } from '@/types/checador';

export async function POST(req: Request) {
  const db = getChecadorDB();
  const body = (await req.json()) as Partial<Employee>;

  if (!body.name?.trim() || !body.curp?.trim() || !body.employeeCode?.trim()) {
    return NextResponse.json(
      { error: 'Nombre, CURP y cédula/número de empleado son obligatorios.' },
      { status: 400 }
    );
  }

  const created: Employee = {
    id: `emp-${Date.now()}`,
    employeeCode: body.employeeCode.trim().toUpperCase(),
    curp: body.curp.trim().toUpperCase(),
    name: body.name.trim(),
    role: body.role?.trim() || 'Barbero',
    branchId: body.branchId || db.branches[0].id,
    scheme: (body.scheme as WorkScheme) || 'reduced',
    weeklyLimitHours: Number(body.weeklyLimitHours) || 46,
    dailyLimitHours: Number(body.dailyLimitHours) || 8,
    active: true,
  };

  db.employees.push(created);
  saveChecadorDB();
  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const db = getChecadorDB();
  const body = (await req.json()) as {
    id?: string;
    scheme?: WorkScheme;
    weeklyLimitHours?: number;
    dailyLimitHours?: number;
    resetDevice?: boolean;
    active?: boolean;
    employer?: Partial<EmployerInfo>;
  };

  if (body.employer) {
    db.employer = { ...db.employer, ...body.employer };
    saveChecadorDB();
    return NextResponse.json({ employer: db.employer });
  }

  if (!body.id) {
    return NextResponse.json({ error: 'Falta id de trabajador.' }, { status: 400 });
  }

  const idx = db.employees.findIndex((e) => e.id === body.id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
  }

  const current = db.employees[idx];
  const updated: Employee = {
    ...current,
    scheme: body.scheme ?? current.scheme,
    weeklyLimitHours: body.weeklyLimitHours ?? current.weeklyLimitHours,
    dailyLimitHours: body.dailyLimitHours ?? current.dailyLimitHours,
    active: body.active ?? current.active,
    boundDeviceId: body.resetDevice ? undefined : current.boundDeviceId,
  };

  db.employees[idx] = updated;
  saveChecadorDB();
  return NextResponse.json(updated);
}
