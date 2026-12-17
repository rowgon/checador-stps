'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  Building2,
  Check,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceEvent,
  Branch,
  DailySummaryRow,
  Employee,
  EmployerInfo,
  IncidentRecord,
  WorkScheme,
} from '@/types/checador';

function computeClientSummaries(
  employees: Employee[],
  events: AttendanceEvent[],
  branches: Branch[],
  dateStr: string
): DailySummaryRow[] {
  return employees.map((emp) => {
    const branch = branches.find((b) => b.id === emp.branchId);
    const dayEvents = events
      .filter((e) => e.employeeId === emp.id && e.dateStr === dateStr)
      .sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));

    if (dayEvents.length === 0) {
      return {
        dateStr,
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.name,
        employeeCurp: emp.curp,
        branchName: branch?.name ?? emp.branchId,
        scheme: emp.scheme,
        entryTime: null,
        lunchMinutes: 0,
        exitTime: null,
        ordinaryHours: 0,
        overtimeHours: 0,
        status: 'descanso',
      };
    }

    const entryEvt = dayEvents.find((e) => e.eventType === 'entry');
    const lunchStartEvt = dayEvents.find((e) => e.eventType === 'lunch_start');
    const lunchEndEvt = dayEvents.find((e) => e.eventType === 'lunch_end');
    const exitEvt = [...dayEvents]
      .reverse()
      .find((e) => e.eventType === 'exit' || e.eventType === 'overtime_bonus');

    let lunchMinutes = 0;
    if (lunchStartEvt && lunchEndEvt) {
      lunchMinutes = Math.max(
        0,
        Math.round(
          (new Date(lunchEndEvt.serverTimestamp).getTime() -
            new Date(lunchStartEvt.serverTimestamp).getTime()) /
            60000
        )
      );
    }

    let totalHours = 0;
    if (entryEvt && exitEvt) {
      const grossMin =
        (new Date(exitEvt.serverTimestamp).getTime() -
          new Date(entryEvt.serverTimestamp).getTime()) /
        60000;
      totalHours = Math.max(0, Number(((grossMin - lunchMinutes) / 60).toFixed(2)));
    }

    const ordinaryHours = Number(Math.min(totalHours, emp.dailyLimitHours).toFixed(2));
    const overtimeHours = Number(Math.max(0, totalHours - emp.dailyLimitHours).toFixed(2));

    let status: DailySummaryRow['status'] = 'completo';
    if (!entryEvt) {
      status = 'omision';
    } else if (!exitEvt) {
      status = lunchStartEvt && !lunchEndEvt ? 'comida' : 'en_turno';
    }

    return {
      dateStr,
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      employeeName: emp.name,
      employeeCurp: emp.curp,
      branchName: branch?.name ?? emp.branchId,
      scheme: emp.scheme,
      entryTime: entryEvt ? entryEvt.serverTimestamp.slice(11, 16) : null,
      lunchMinutes,
      exitTime: exitEvt ? exitEvt.serverTimestamp.slice(11, 16) : null,
      ordinaryHours,
      overtimeHours,
      status,
    };
  });
}

export default function AdminStpsPage() {
  const [employer, setEmployer] = useState<EmployerInfo | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [events, setEvents] = useState<AttendanceEvent[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [weeklyHoursByEmployee, setWeeklyHoursByEmployee] = useState<Record<string, number>>({});

  const [tab, setTab] = useState<'report' | 'employees' | 'incidents' | 'qr' | 'employer'>('report');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);

  // QR previews
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  // New employee form
  const [newCode, setNewCode] = useState('');
  const [newCurp, setNewCurp] = useState('');
  const [newName, setNewName] = useState('');
  const newRole = 'Barbero';
  const [newBranch, setNewBranch] = useState('recreo');
  const [newScheme, setNewScheme] = useState<WorkScheme>('reduced');
  const [newWeeklyLimit, setNewWeeklyLimit] = useState('46');

  const loadState = useCallback(async () => {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setEmployer(data.employer);
    setBranches(data.branches);
    setEmployees(data.employees);
    setEvents(data.events);
    setIncidents(data.incidents);
    setWeeklyHoursByEmployee(data.weeklyHoursByEmployee ?? {});
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/state', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setSelectedDate((prev) => prev || new Date(Date.now() - 86400000).toISOString().slice(0, 10));
        setEmployer(data.employer);
        setBranches(data.branches);
        setEmployees(data.employees);
        setEvents(data.events);
        setIncidents(data.incidents);
        setWeeklyHoursByEmployee(data.weeklyHoursByEmployee ?? {});
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'qr' || branches.length === 0 || typeof window === 'undefined') return;
    const origin = window.location.origin;
    Promise.all(
      branches.map(async (b) => {
        const url = `${origin}/?branch=${encodeURIComponent(b.id)}`;
        const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
        return [b.id, dataUrl] as const;
      })
    )
      .then((entries) => {
        setQrDataUrls(Object.fromEntries(entries));
      })
      .catch(() => {});
  }, [tab, branches]);

  const summaries = useMemo(() => {
    const filteredEmps =
      branchFilter === 'all' ? employees : employees.filter((e) => e.branchId === branchFilter);
    return computeClientSummaries(filteredEmps, events, branches, selectedDate);
  }, [employees, events, branches, selectedDate, branchFilter]);

  const kpis = useMemo(() => {
    const worked = summaries.filter((r) => r.status !== 'descanso').length;
    const rest = summaries.filter((r) => r.status === 'descanso').length;
    const ordinary = summaries.reduce((s, r) => s + r.ordinaryHours, 0);
    const overtime = summaries.reduce((s, r) => s + r.overtimeHours, 0);
    const pendingInc = incidents.filter((i) => i.status === 'pending').length;
    return {
      worked,
      rest,
      ordinary: ordinary.toFixed(1),
      overtime: overtime.toFixed(1),
      pendingInc,
    };
  }, [summaries, incidents]);

  const updateEmployee = async (
    id: string,
    patch: { scheme?: WorkScheme; weeklyLimitHours?: number; resetDevice?: boolean }
  ) => {
    const res = await fetch('/api/employees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    if (res.ok) {
      setNotice('Configuración del trabajador actualizada.');
      await loadState();
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/employees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeCode: newCode,
        curp: newCurp,
        name: newName,
        role: newRole,
        branchId: newBranch,
        scheme: newScheme,
        weeklyLimitHours: Number(newWeeklyLimit) || 46,
      }),
    });
    if (res.ok) {
      setNewCode('');
      setNewCurp('');
      setNewName('');
      setNotice('Trabajador dado de alta con CURP y cédula.');
      await loadState();
    }
  };

  const resolveIncident = async (id: string, status: 'approved' | 'rejected') => {
    const res = await fetch('/api/incidents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      setNotice(`Incidencia marcada como ${status === 'approved' ? 'aprobada' : 'rechazada'}.`);
      await loadState();
    }
  };

  const saveEmployer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employer) return;
    const res = await fetch('/api/employees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employer }),
    });
    if (res.ok) {
      setNotice('Datos fiscales y patronales guardados.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="bg-slate-900 text-white px-6 py-4 print:hidden">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="font-bold text-base">Panel Administrativo STPS · DOF 16/12/2026</h1>
              <p className="text-xs text-slate-300">
                {employer?.razonSocial} · RFC {employer?.rfc} · Reg. Patronal {employer?.registroPatronal}
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
          >
            Ir al Checador Móvil
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between print:hidden">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 print:hidden">
          {[
            { id: 'report', label: 'Reportes y Exportación STPS', icon: FileText },
            { id: 'employees', label: 'Plantilla y Esquemas (46h / Bono)', icon: Users },
            { id: 'incidents', label: `Aclaraciones 15d (${kpis.pendingInc})`, icon: FileSpreadsheet },
            { id: 'qr', label: 'Códigos QR por Sede (9)', icon: QrCode },
            { id: 'employer', label: 'Datos del Empleador', icon: Building2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={[
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors',
                  tab === item.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100',
                ].join(' ')}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Report & STPS Exports */}
        {tab === 'report' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Asistencias ({selectedDate})</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{kpis.worked}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">En Descanso / Sin marca</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{kpis.rest}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Horas Ordinarias</p>
                <p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.ordinary} h</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500">Horas Extra / Bono</p>
                <p className="text-2xl font-bold text-blue-700 mt-1">{kpis.overtime} h</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs"
                />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs bg-white"
                >
                  <option value="all">Todas las sucursales (9)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/api/export?format=csv&date=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Exportar .CSV
                </a>
                <a
                  href={`/api/export?format=json&date=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <FileJson className="w-4 h-4" /> Exportar .JSON
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Imprimir / .PDF
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Cédula</th>
                    <th className="p-3">Trabajador / CURP</th>
                    <th className="p-3">Sucursal</th>
                    <th className="p-3">Esquema</th>
                    <th className="p-3">Entrada</th>
                    <th className="p-3">Comida</th>
                    <th className="p-3">Salida</th>
                    <th className="p-3">Ord.</th>
                    <th className="p-3">Extra</th>
                    <th className="p-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaries.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold">{row.employeeCode}</td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900">{row.employeeName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{row.employeeCurp}</div>
                      </td>
                      <td className="p-3 text-slate-700">{row.branchName}</td>
                      <td className="p-3">
                        <span
                          className={[
                            'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                            row.scheme === 'overtime_bonus'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800',
                          ].join(' ')}
                        >
                          {row.scheme === 'overtime_bonus' ? 'Horas Extra' : 'Reducida'}
                        </span>
                      </td>
                      <td className="p-3 font-mono">{row.entryTime ?? '—'}</td>
                      <td className="p-3 font-mono">{row.lunchMinutes ? `${row.lunchMinutes}m` : '—'}</td>
                      <td className="p-3 font-mono">{row.exitTime ?? '—'}</td>
                      <td className="p-3 font-mono font-semibold text-emerald-700">
                        {row.ordinaryHours}h
                      </td>
                      <td className="p-3 font-mono font-semibold text-blue-700">
                        {row.overtimeHours}h
                      </td>
                      <td className="p-3 capitalize font-semibold text-slate-700">
                        {row.status.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Employees & Work Schemes */}
        {tab === 'employees' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateEmployee}
              className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4" /> Alta de Trabajador (Datos obligatorios DOF)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <input
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Cédula (BS-007)"
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs uppercase"
                  required
                />
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nombre completo"
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs"
                  required
                />
                <input
                  value={newCurp}
                  onChange={(e) => setNewCurp(e.target.value)}
                  placeholder="CURP (18 caracteres)"
                  maxLength={18}
                  className="h-9 rounded-xl border border-slate-300 px-3 text-xs uppercase"
                  required
                />
                <select
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                  className="h-9 rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newScheme}
                  onChange={(e) => setNewScheme(e.target.value as WorkScheme)}
                  className="h-9 rounded-xl border border-slate-300 px-2.5 text-xs bg-white"
                >
                  <option value="reduced">Jornada Reducida</option>
                  <option value="overtime_bonus">Horas Extra / Bono</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={newWeeklyLimit}
                    onChange={(e) => setNewWeeklyLimit(e.target.value)}
                    className="w-16 h-9 rounded-xl border border-slate-300 px-2 text-xs"
                    title="Horas semanales"
                  />
                  <button
                    type="submit"
                    className="flex-1 h-9 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-600 uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Cédula</th>
                    <th className="p-3">Trabajador / CURP</th>
                    <th className="p-3">Sede</th>
                    <th className="p-3">Esquema / Bono</th>
                    <th className="p-3">Tope Semanal</th>
                    <th className="p-3">Avance Semana</th>
                    <th className="p-3">Dispositivo Antitrampa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((emp) => (
                    <tr key={emp.id}>
                      <td className="p-3 font-mono font-bold">{emp.employeeCode}</td>
                      <td className="p-3">
                        <div className="font-semibold">{emp.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{emp.curp}</div>
                      </td>
                      <td className="p-3">
                        {branches.find((b) => b.id === emp.branchId)?.name ?? emp.branchId}
                      </td>
                      <td className="p-3">
                        <select
                          value={emp.scheme}
                          onChange={(e) =>
                            void updateEmployee(emp.id, { scheme: e.target.value as WorkScheme })
                          }
                          className="h-8 rounded-lg border border-slate-300 px-2 text-xs bg-white"
                        >
                          <option value="reduced">Jornada Reducida</option>
                          <option value="overtime_bonus">Horas Extra / Bono</option>
                        </select>
                      </td>
                      <td className="p-3">
                        <select
                          value={emp.weeklyLimitHours}
                          onChange={(e) =>
                            void updateEmployee(emp.id, {
                              weeklyLimitHours: Number(e.target.value),
                            })
                          }
                          className="h-8 rounded-lg border border-slate-300 px-2 text-xs bg-white"
                        >
                          <option value={46}>46 h/sem</option>
                          <option value={44}>44 h/sem</option>
                          <option value={42}>42 h/sem</option>
                          <option value={40}>40 h/sem (Meta 2030)</option>
                        </select>
                      </td>
                      <td className="p-3 font-mono">
                        <span
                          className={[
                            'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                            (weeklyHoursByEmployee[emp.id] ?? 0) >= emp.weeklyLimitHours
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-700',
                          ].join(' ')}
                        >
                          {weeklyHoursByEmployee[emp.id] ?? 0}h / {emp.weeklyLimitHours}h
                        </span>
                      </td>
                      <td className="p-3">
                        {emp.boundDeviceId ? (
                          <button
                            type="button"
                            onClick={() => void updateEmployee(emp.id, { resetDevice: true })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-[11px] font-semibold cursor-pointer"
                          >
                            <Smartphone className="w-3.5 h-3.5" /> Desvincular ({emp.boundDeviceId})
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sin vincular</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: 15-day Incidents */}
        {tab === 'incidents' && (
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {incidents.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No hay aclaraciones o incidencias.</p>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {inc.employeeName}{' '}
                      <span className="text-xs font-mono text-slate-500">({inc.employeeCurp})</span>
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      <strong>{inc.dateStr}</strong> · {inc.type.replace('_', ' ')} — {inc.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inc.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void resolveIncident(inc.id, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Aprobar
                        </button>
                        <button
                          type="button"
                          onClick={() => void resolveIncident(inc.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Rechazar
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                        {inc.status}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 4: Branch QR Codes */}
        {tab === 'qr' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((b) => (
              <div
                key={b.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col items-center text-center gap-3"
              >
                <div>
                  <h3 className="font-bold text-sm text-slate-900">{b.name}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{b.address}</p>
                </div>
                {qrDataUrls[b.id] ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrls[b.id]}
                    alt={`QR ${b.name}`}
                    className="w-44 h-44 rounded-xl border border-slate-200"
                  />
                ) : (
                  <div className="w-44 h-44 bg-slate-100 rounded-xl animate-pulse" />
                )}
                {qrDataUrls[b.id] && (
                  <a
                    href={qrDataUrls[b.id]}
                    download={`QR-Checador-${b.id}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> Descargar PNG
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Tab 5: Employer Info */}
        {tab === 'employer' && employer && (
          <form
            onSubmit={saveEmployer}
            className="bg-white rounded-2xl border border-slate-200 p-5 max-w-xl space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900">
              Datos del Empleador (Requeridos en reportes STPS)
            </h2>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Razón Social</label>
                <input
                  value={employer.razonSocial}
                  onChange={(e) => setEmployer({ ...employer, razonSocial: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-300 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">RFC</label>
                  <input
                    value={employer.rfc}
                    onChange={(e) => setEmployer({ ...employer, rfc: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-300 px-3 uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Registro Patronal</label>
                  <input
                    value={employer.registroPatronal}
                    onChange={(e) => setEmployer({ ...employer, registroPatronal: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-300 px-3 uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Domicilio Fiscal</label>
                <input
                  value={employer.domicilioFiscal}
                  onChange={(e) => setEmployer({ ...employer, domicilioFiscal: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-300 px-3"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 h-9 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Guardar datos patronales
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
