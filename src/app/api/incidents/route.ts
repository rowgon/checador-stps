import { NextResponse } from 'next/server';
import { getChecadorDB, loadChecadorStateAsync, saveChecadorDB } from '@/lib/stpsDb';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type { IncidentRecord, IncidentType } from '@/types/checador';

export async function POST(req: Request) {
  const body = (await req.json()) as {
    employeeId: string;
    dateStr: string;
    type: IncidentType;
    description: string;
  };

  if (!body.description?.trim()) {
    return NextResponse.json(
      { error: 'Describe el motivo de la aclaración o incidencia.' },
      { status: 400 }
    );
  }

  const state = await loadChecadorStateAsync();
  const emp = state.employees.find((e) => e.id === body.employeeId);
  if (!emp) {
    return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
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

  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('checador_incidents').insert({
      id: created.id,
      employee_id: created.employeeId,
      employee_name: created.employeeName,
      employee_curp: created.employeeCurp,
      branch_id: created.branchId,
      date_str: created.dateStr,
      type: created.type,
      description: created.description,
      status: created.status,
      created_at: created.createdAt,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(created, { status: 201 });
  }

  const db = getChecadorDB();
  db.incidents.unshift(created);
  saveChecadorDB();
  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    id: string;
    status: 'approved' | 'rejected';
    resolutionNote?: string;
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from('checador_incidents')
      .update({
        status: body.status,
        resolved_at: new Date().toISOString(),
        resolution_note: body.resolutionNote?.trim() || null,
      })
      .eq('id', body.id)
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(data);
  }

  const db = getChecadorDB();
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
