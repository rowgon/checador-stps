import { NextResponse } from 'next/server';
import { computeDailySummaries, loadChecadorStateAsync } from '@/lib/stpsDb';

export async function GET(req: Request) {
  const state = await loadChecadorStateAsync();
  const url = new URL(req.url);
  const format = (url.searchParams.get('format') || 'json').toLowerCase();
  const dateStr = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);

  const summaries = computeDailySummaries(
    state.employees,
    state.events,
    state.branches,
    dateStr
  );

  if (format === 'csv') {
    const header = [
      'Empleador_RazonSocial',
      'Empleador_RFC',
      'Registro_Patronal',
      'Fecha',
      'Cedula',
      'Trabajador',
      'CURP',
      'Sucursal',
      'Esquema',
      'Entrada',
      'Descanso_Min',
      'Salida',
      'Horas_Ordinarias',
      'Horas_Extraordinarias',
      'Estado',
    ].join(',');

    const rows = summaries.map((r) =>
      [
        `"${state.employer.razonSocial}"`,
        state.employer.rfc,
        state.employer.registroPatronal,
        r.dateStr,
        r.employeeCode,
        `"${r.employeeName}"`,
        r.employeeCurp,
        `"${r.branchName}"`,
        r.scheme,
        r.entryTime ?? '',
        r.lunchMinutes,
        r.exitTime ?? '',
        r.ordinaryHours,
        r.overtimeHours,
        r.status,
      ].join(',')
    );

    const csv = [header, ...rows].join('\n');
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="STPS-Jornada-${dateStr}.csv"`,
      },
    });
  }

  const payload = {
    normativa: 'DOF 16/12/2026 - STPS Registro Electrónico de la Jornada Laboral',
    generadoEn: new Date().toISOString(),
    empleador: state.employer,
    fechaCorte: dateStr,
    resumenJornadas: summaries,
    eventosInmutables: state.events,
    incidencias: state.incidents,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="STPS-Jornada-${dateStr}.json"`,
    },
  });
}
