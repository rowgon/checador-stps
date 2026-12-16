import { NextResponse } from 'next/server';
import { getChecadorDB, saveChecadorDB } from '@/lib/stpsDb';
import type { IncidentRecord, IncidentType } from '@/types/checador';

export async function POST(req: Request) {
  const db = getChecadorDB();
  const body = (await req.json()) as {
    employeeId: string;
    dateStr: string;
    type: IncidentType;
    description: string;
  };

  const emp = db.employees.find((e) => e.id === body.employeeId);
  if (!emp) {
    return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
  }
  if (!body.description?.trim()) {
    return NextResponse.json({ error: 'Describe el motivo de la aclaración o incidencia.' }, { status: 400 });
  }

  const created: IncidentRecord = {
    id: `inc-${Date.now()}`,
    employeeId: emp.id,
    employeeName: emp.name,
    employeeCurp: emp.curp,
    branchId: emp.branchId,
    dateStr: body.dateStr || new Date().toISOString().slice(0, 10),
    type: body.type || 'aclaracion_15d',
    description: body.description.trim(),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  db.incidents.unshift(created);
  saveChecadorDB();
  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const db = getChecadorDB();
  const body = (await req.json()) as {
    id: string;
    status: 'approved' | 'rejected';
    resolutionNote?: string;
  };

  const idx = db.incidents.findIndex((i) => i.id === body.id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Incidencia no encontrada.' }, { status: 404 });
  }

  db.incidents[idx] = {
    ...db.incidents[idx],
    status: body.status,
    resolvedAt: new Date().toISOString(),
    resolutionNote: body.resolutionNote?.trim() || undefined,
  };
  saveChecadorDB();
  return NextResponse.json(db.incidents[idx]);
}
