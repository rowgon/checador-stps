import { NextResponse } from 'next/server';
import { getChecadorDB, saveChecadorDB } from '@/lib/stpsDb';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type { Employee, EmployerInfo, WorkScheme } from '@/types/checador';

export async function POST(req: Request) {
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
    branchId: body.branchId || 'recreo',
    scheme: (body.scheme as WorkScheme) || 'reduced',
    weeklyLimitHours: Number(body.weeklyLimitHours) || 46,
    dailyLimitHours: Number(body.dailyLimitHours) || 8,
    pin: body.pin?.trim() || '1234',
    active: true,
  };

  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from('checador_employees').insert({
      id: created.id,
      employee_code: created.employeeCode,
      curp: created.curp,
      name: created.name,
      role: created.role,
      branch_id: created.branchId,
      scheme: created.scheme,
      weekly_limit_hours: created.weeklyLimitHours,
      daily_limit_hours: created.dailyLimitHours,
      pin: created.pin,
      active: true,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(created, { status: 201 });
  }

  const db = getChecadorDB();
  db.employees.push(created);
  saveChecadorDB();
  return NextResponse.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    id?: string;
    employeeCode?: string;
    curp?: string;
    name?: string;
    role?: string;
    branchId?: string;
    scheme?: WorkScheme;
    weeklyLimitHours?: number;
    dailyLimitHours?: number;
    pin?: string;
    currentPin?: string;
    avatarUrl?: string;
    resetDevice?: boolean;
    active?: boolean;
    employer?: Partial<EmployerInfo>;
  };

  const sb = getSupabaseClient();

  if (body.employer) {
    if (sb) {
      await sb
        .from('checador_employer')
        .update({
          razon_social: body.employer.razonSocial,
          rfc: body.employer.rfc,
          registro_patronal: body.employer.registroPatronal,
          domicilio_fiscal: body.employer.domicilioFiscal,
        })
        .eq('id', 'default');
      return NextResponse.json({ employer: body.employer });
    }
    const db = getChecadorDB();
    db.employer = { ...db.employer, ...body.employer };
    saveChecadorDB();
    return NextResponse.json({ employer: db.employer });
  }

  if (!body.id) {
    return NextResponse.json({ error: 'Falta id de trabajador.' }, { status: 400 });
  }

  if (sb) {
    if (body.currentPin !== undefined) {
      const { data: existing } = await sb
        .from('checador_employees')
        .select('pin')
        .eq('id', body.id)
        .single();
      if (!existing || (existing.pin ?? '1234') !== body.currentPin.trim()) {
        return NextResponse.json({ error: 'El PIN actual no coincide.' }, { status: 403 });
      }
    }
    const patch: Record<string, unknown> = {};
    if (body.employeeCode !== undefined) patch.employee_code = body.employeeCode.trim().toUpperCase();
    if (body.curp !== undefined) patch.curp = body.curp.trim().toUpperCase();
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.role !== undefined) patch.role = body.role.trim();
    if (body.branchId !== undefined) patch.branch_id = body.branchId;
    if (body.scheme !== undefined) patch.scheme = body.scheme;
    if (body.weeklyLimitHours !== undefined) patch.weekly_limit_hours = Number(body.weeklyLimitHours);
    if (body.dailyLimitHours !== undefined) patch.daily_limit_hours = Number(body.dailyLimitHours);
    if (body.pin !== undefined && body.pin.trim()) patch.pin = body.pin.trim();
    if (body.avatarUrl !== undefined) patch.avatar_url = body.avatarUrl;
    if (body.active !== undefined) patch.active = body.active;
    if (body.resetDevice) patch.bound_device_id = null;

    const { data, error } = await sb
      .from('checador_employees')
      .update(patch)
      .eq('id', body.id)
      .select()
      .single();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  const db = getChecadorDB();
  const idx = db.employees.findIndex((e) => e.id === body.id);
  if (idx === -1) {
    return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
  }

  const current = db.employees[idx];
  if (body.currentPin !== undefined && (current.pin ?? '1234') !== body.currentPin.trim()) {
    return NextResponse.json({ error: 'El PIN actual no coincide.' }, { status: 403 });
  }
  const updated: Employee = {
    ...current,
    employeeCode: body.employeeCode ? body.employeeCode.trim().toUpperCase() : current.employeeCode,
    curp: body.curp ? body.curp.trim().toUpperCase() : current.curp,
    name: body.name ? body.name.trim() : current.name,
    role: body.role ? body.role.trim() : current.role,
    branchId: body.branchId ?? current.branchId,
    scheme: body.scheme ?? current.scheme,
    weeklyLimitHours: body.weeklyLimitHours ?? current.weeklyLimitHours,
    dailyLimitHours: body.dailyLimitHours ?? current.dailyLimitHours,
    pin: body.pin?.trim() ? body.pin.trim() : current.pin,
    avatarUrl: body.avatarUrl !== undefined ? body.avatarUrl : current.avatarUrl,
    active: body.active ?? current.active,
    boundDeviceId: body.resetDevice ? undefined : current.boundDeviceId,
  };

  db.employees[idx] = updated;
  saveChecadorDB();
  return NextResponse.json(updated);
}
