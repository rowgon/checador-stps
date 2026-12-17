'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { AdminHoursDashboard, type AdminEmployeeChartRow } from '@/components/HoursCharts';
import { computeWorkerWeekSeries, getWeekDates } from '@/lib/hoursHelpers';
import {
  Building2,
  Check,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  Lock,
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

const ADMIN_AUTH_KEY = 'checador:adminAuth';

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
  const [adminUser, setAdminUser] = useState<{ email: string; name: string } | null>(null);
  const [loginEmail, setLoginEmail] = useState('sergio@barbershop.mx');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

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

  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  // New employee form
  const [newCode, setNewCode] = useState('');
  const [newCurp, setNewCurp] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('Barbero');
  const [newBranch, setNewBranch] = useState('recreo');
  const [newScheme, setNewScheme] = useState<WorkScheme>('reduced');
  const [newWeeklyLimit, setNewWeeklyLimit] = useState('46');
  const [newPin, setNewPin] = useState('1234');

  // Edit employee modal
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);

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
    Promise.resolve().then(() => {
      if (!active) return;
      const saved = window.localStorage.getItem(ADMIN_AUTH_KEY);
      if (saved) {
        try {
          setAdminUser(JSON.parse(saved));
        } catch {
          // Ignore
        }
      }
      setSelectedDate((prev) => prev || new Date().toISOString().slice(0, 10));
    });

    fetch('/api/state', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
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

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'admin',
          username: loginEmail,
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Credenciales inválidas.');
      } else {
        const userObj = { email: data.email, name: data.name };
        setAdminUser(userObj);
        window.localStorage.setItem(ADMIN_AUTH_KEY, JSON.stringify(userObj));
        setLoginPassword('');
      }
    } catch {
      setLoginError('Error de conexión.');
    } finally {
      setLoggingIn(false);
    }
  };

  const summaries = useMemo(() => {
    const filteredEmps =
      branchFilter === 'all' ? employees : employees.filter((e) => e.branchId === branchFilter);
    return computeClientSummaries(filteredEmps, events, branches, selectedDate);
  }, [employees, events, branches, selectedDate, branchFilter]);

  const adminChartData = useMemo(() => {
    if (!selectedDate) {
      return { employeeRows: [] as AdminEmployeeChartRow[], weekSeries: [] };
    }
    const refDate = new Date(`${selectedDate}T12:00:00`);
    const filteredEmps =
      branchFilter === 'all' ? employees : employees.filter((e) => e.branchId === branchFilter);
    const weekDates = getWeekDates(refDate);
    const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const weekSeries = weekDates.map((dStr, idx) => ({
      dateStr: dStr,
      dayLabel: dayLabels[idx],
      ordinaryHours: 0,
      overtimeHours: 0,
    }));

    const employeeRows: AdminEmployeeChartRow[] = filteredEmps.map((emp) => {
      const series = computeWorkerWeekSeries(emp, events, refDate);
      let ordSum = 0;
      let extSum = 0;
      series.forEach((pt, idx) => {
        ordSum += pt.ordinaryHours;
        extSum += pt.overtimeHours;
        weekSeries[idx].ordinaryHours = Number(
          (weekSeries[idx].ordinaryHours + pt.ordinaryHours).toFixed(2)
        );
        weekSeries[idx].overtimeHours = Number(
          (weekSeries[idx].overtimeHours + pt.overtimeHours).toFixed(2)
        );
      });
      return {
        code: emp.employeeCode,
        name: emp.name.split(' ')[0],
        ordinaryHours: Number(ordSum.toFixed(1)),
        overtimeHours: Number(extSum.toFixed(1)),
        weeklyLimitHours: emp.weeklyLimitHours,
      };
    });

    return { employeeRows, weekSeries };
  }, [employees, events, selectedDate, branchFilter]);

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
    patch: Partial<Employee> & { resetDevice?: boolean }
  ) => {
    const res = await fetch('/api/employees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    if (res.ok) {
      setNotice('Ficha del trabajador actualizada correctamente.');
      await loadState();
    }
  };

  const handleSaveEditedEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    await updateEmployee(editingEmp.id, {
      employeeCode: editingEmp.employeeCode,
      curp: editingEmp.curp,
      name: editingEmp.name,
      role: editingEmp.role,
      branchId: editingEmp.branchId,
      scheme: editingEmp.scheme,
      weeklyLimitHours: editingEmp.weeklyLimitHours,
      dailyLimitHours: editingEmp.dailyLimitHours,
      pin: editingEmp.pin,
      active: editingEmp.active,
    });
    setEditingEmp(null);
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
        pin: newPin || '1234',
      }),
    });
    if (res.ok) {
      setNewCode('');
      setNewCurp('');
      setNewName('');
      setNewRole('Barbero');
      setNewPin('1234');
      setNotice('Trabajador dado de alta con CURP, cédula y PIN.');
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

  if (!adminUser) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 text-slate-950">
        <div className="bg-white rounded-2xl border border-slate-300 shadow-sm max-w-md w-full p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-950 text-white flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg text-slate-950">Panel Administrativo STPS</h1>
              <p className="text-xs font-medium text-slate-700">
                Acceso exclusivo para administrador · DOF 16/12/2026
              </p>
            </div>
          </div>

          {loginError && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 text-xs font-semibold text-rose-900">
              {loginError}
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Correo de administrador
              </label>
              <input
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-400 px-3 text-sm font-medium text-slate-950"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Contraseña</label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 rounded-xl border border-slate-400 px-3 text-sm font-medium text-slate-950"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full h-10 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer"
            >
              {loggingIn ? 'Verificando...' : 'Iniciar sesión'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 text-xs text-slate-700 space-y-1.5">
            <p className="font-bold text-slate-900">Accesos demo:</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoginEmail('sergio@barbershop.mx');
                  setLoginPassword('Sergio2026!');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-semibold text-slate-900 hover:bg-slate-200 cursor-pointer"
              >
                Sergio (sergio@barbershop.mx)
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginEmail('admin@barbershop.mx');
                  setLoginPassword('Admin2026!');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-semibold text-slate-900 hover:bg-slate-200 cursor-pointer"
              >
                Admin (admin@barbershop.mx)
              </button>
            </div>
          </div>

          <div className="text-center">
            <Link href="/" className="text-xs font-bold text-slate-700 hover:text-slate-950 underline">
              ← Volver al Checador Móvil
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-12 text-slate-950">
      <header className="bg-slate-950 text-white px-6 py-4 print:hidden">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="font-bold text-base">Panel Administrativo STPS · DOF 16/12/2026</h1>
              <p className="text-xs text-slate-200">
                {employer?.razonSocial} · RFC {employer?.rfc} · Reg. Patronal {employer?.registroPatronal}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-slate-200 font-medium hidden sm:inline">
              {adminUser.name}
            </span>
            <Link
              href="/"
              className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
            >
              Ir al Checador Móvil
            </Link>
            <button
              type="button"
              onClick={() => {
                setAdminUser(null);
                window.localStorage.removeItem(ADMIN_AUTH_KEY);
              }}
              className="text-xs font-semibold px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-700 border border-slate-700 text-white cursor-pointer"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-2.5 text-xs font-semibold text-emerald-950 flex items-center justify-between print:hidden">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-300 pb-3 print:hidden">
          {[
            { id: 'report', label: 'Reportes y Exportación STPS', icon: FileText },
            { id: 'employees', label: 'Plantilla, Fichas y Bono', icon: Users },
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
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors',
                  tab === item.id
                    ? 'bg-slate-950 text-white'
                    : 'bg-white text-slate-900 border border-slate-300 hover:bg-slate-200',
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
              <div className="bg-white rounded-2xl border border-slate-300 p-4">
                <p className="text-xs font-semibold text-slate-700">Asistencias ({selectedDate})</p>
                <p className="text-2xl font-bold text-slate-950 mt-1">{kpis.worked}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-300 p-4">
                <p className="text-xs font-semibold text-slate-700">En Descanso / Sin marca</p>
                <p className="text-2xl font-bold text-slate-950 mt-1">{kpis.rest}</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-300 p-4">
                <p className="text-xs font-semibold text-slate-700">Horas Ordinarias</p>
                <p className="text-2xl font-bold text-emerald-700 mt-1">{kpis.ordinary} h</p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-300 p-4">
                <p className="text-xs font-semibold text-slate-700">Horas Extra / Bono</p>
                <p className="text-2xl font-bold text-blue-700 mt-1">{kpis.overtime} h</p>
              </div>
            </div>

            {adminChartData.weekSeries.length > 0 && (
              <AdminHoursDashboard
                employeeRows={adminChartData.employeeRows}
                weekSeries={adminChartData.weekSeries}
              />
            )}

            <div className="bg-white rounded-2xl border border-slate-300 p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950"
                />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950 bg-white"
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Exportar .CSV
                </a>
                <a
                  href={`/api/export?format=json&date=${selectedDate}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                >
                  <FileJson className="w-4 h-4" /> Exportar .JSON
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Imprimir / .PDF
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-200 text-slate-900 uppercase text-[11px] font-bold">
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
                <tbody className="divide-y divide-slate-200">
                  {summaries.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-slate-950">{row.employeeCode}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-950">{row.employeeName}</div>
                        <div className="text-[11px] font-mono font-medium text-slate-700">{row.employeeCurp}</div>
                      </td>
                      <td className="p-3 font-medium text-slate-900">{row.branchName}</td>
                      <td className="p-3">
                        <span
                          className={[
                            'px-2 py-0.5 rounded-full text-[11px] font-bold',
                            row.scheme === 'overtime_bonus'
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-emerald-100 text-emerald-900',
                          ].join(' ')}
                        >
                          {row.scheme === 'overtime_bonus' ? 'Horas Extra' : 'Reducida'}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-semibold text-slate-900">{row.entryTime ?? '—'}</td>
                      <td className="p-3 font-mono font-semibold text-slate-900">{row.lunchMinutes ? `${row.lunchMinutes}m` : '—'}</td>
                      <td className="p-3 font-mono font-semibold text-slate-900">{row.exitTime ?? '—'}</td>
                      <td className="p-3 font-mono font-bold text-emerald-800">
                        {row.ordinaryHours}h
                      </td>
                      <td className="p-3 font-mono font-bold text-blue-800">
                        {row.overtimeHours}h
                      </td>
                      <td className="p-3 capitalize font-bold text-slate-900">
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
              className="bg-white rounded-2xl border border-slate-300 p-4 space-y-3"
            >
              <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
                <UserPlus className="w-4 h-4" /> Alta de Trabajador (Datos obligatorios DOF)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
                <input
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Cédula (BS-007)"
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950 placeholder:text-slate-600 uppercase"
                  required
                />
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nombre completo"
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950 placeholder:text-slate-600"
                  required
                />
                <input
                  value={newCurp}
                  onChange={(e) => setNewCurp(e.target.value)}
                  placeholder="CURP (18 chars)"
                  maxLength={18}
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950 placeholder:text-slate-600 uppercase"
                  required
                />
                <select
                  value={newBranch}
                  onChange={(e) => setNewBranch(e.target.value)}
                  className="h-9 rounded-xl border border-slate-400 px-2.5 text-xs font-semibold text-slate-950 bg-white"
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
                  className="h-9 rounded-xl border border-slate-400 px-2.5 text-xs font-semibold text-slate-950 bg-white"
                >
                  <option value="reduced">Jornada Reducida</option>
                  <option value="overtime_bonus">Horas Extra / Bono</option>
                </select>
                <input
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="PIN (1234)"
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={newWeeklyLimit}
                    onChange={(e) => setNewWeeklyLimit(e.target.value)}
                    className="w-16 h-9 rounded-xl border border-slate-400 px-2 text-xs font-semibold text-slate-950"
                    title="Horas semanales"
                  />
                  <button
                    type="submit"
                    className="flex-1 h-9 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-slate-300 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-200 text-slate-900 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="p-3">Cédula</th>
                    <th className="p-3">Trabajador / CURP</th>
                    <th className="p-3">Sede</th>
                    <th className="p-3">Esquema / Bono</th>
                    <th className="p-3">Tope Semanal</th>
                    <th className="p-3">Avance Semana</th>
                    <th className="p-3">Equipo / Ficha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {employees.map((emp) => (
                    <tr key={emp.id} className={!emp.active ? 'opacity-60 bg-slate-50' : ''}>
                      <td className="p-3 font-mono font-bold text-slate-950">{emp.employeeCode}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          {emp.avatarUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={emp.avatarUrl}
                              alt={emp.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-400 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                              {emp.name
                                .split(' ')
                                .slice(0, 2)
                                .map((n) => n[0])
                                .join('')}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-950">{emp.name}</div>
                            <div className="text-[11px] font-mono font-medium text-slate-700">{emp.curp}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-medium text-slate-900">
                        {branches.find((b) => b.id === emp.branchId)?.name ?? emp.branchId}
                      </td>
                      <td className="p-3">
                        <select
                          value={emp.scheme}
                          onChange={(e) =>
                            void updateEmployee(emp.id, { scheme: e.target.value as WorkScheme })
                          }
                          className="h-8 rounded-lg border border-slate-400 px-2 text-xs font-semibold text-slate-950 bg-white"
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
                          className="h-8 rounded-lg border border-slate-400 px-2 text-xs font-semibold text-slate-950 bg-white"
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
                            'px-2 py-0.5 rounded-full text-[11px] font-bold',
                            (weeklyHoursByEmployee[emp.id] ?? 0) >= emp.weeklyLimitHours
                              ? 'bg-blue-100 text-blue-900'
                              : 'bg-slate-200 text-slate-900',
                          ].join(' ')}
                        >
                          {weeklyHoursByEmployee[emp.id] ?? 0}h / {emp.weeklyLimitHours}h
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingEmp({ ...emp })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 text-[11px] font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" /> Editar ficha
                          </button>
                          {emp.boundDeviceId && (
                            <button
                              type="button"
                              onClick={() => void updateEmployee(emp.id, { resetDevice: true })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200 hover:bg-rose-100 text-slate-900 hover:text-rose-900 text-[11px] font-bold cursor-pointer"
                              title={`Desvincular ${emp.boundDeviceId}`}
                            >
                              <Smartphone className="w-3 h-3" /> Desvincular
                            </button>
                          )}
                        </div>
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
          <div className="bg-white rounded-2xl border border-slate-300 divide-y divide-slate-200">
            {incidents.length === 0 ? (
              <p className="p-6 text-xs font-medium text-slate-700">No hay aclaraciones o incidencias.</p>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-950">
                      {inc.employeeName}{' '}
                      <span className="text-xs font-mono text-slate-700">({inc.employeeCurp})</span>
                    </p>
                    <p className="text-xs font-medium text-slate-800 mt-0.5">
                      <strong>{inc.dateStr}</strong> · {inc.type.replace('_', ' ')} — {inc.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {inc.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void resolveIncident(inc.id, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Aprobar
                        </button>
                        <button
                          type="button"
                          onClick={() => void resolveIncident(inc.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Rechazar
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-slate-200 text-slate-900">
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
                className="bg-white rounded-2xl border border-slate-300 p-4 flex flex-col items-center text-center gap-3"
              >
                <div>
                  <h3 className="font-bold text-sm text-slate-950">{b.name}</h3>
                  <p className="text-[11px] font-medium text-slate-700 mt-0.5">{b.address}</p>
                </div>
                {qrDataUrls[b.id] ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrls[b.id]}
                    alt={`QR ${b.name}`}
                    className="w-44 h-44 rounded-xl border border-slate-300"
                  />
                ) : (
                  <div className="w-44 h-44 bg-slate-200 rounded-xl animate-pulse" />
                )}
                {qrDataUrls[b.id] && (
                  <a
                    href={qrDataUrls[b.id]}
                    download={`QR-Checador-${b.id}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 text-white text-xs font-bold"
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
            className="bg-white rounded-2xl border border-slate-300 p-5 max-w-xl space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-950">
              Datos del Empleador (Requeridos en reportes STPS)
            </h2>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Razón Social</label>
                <input
                  value={employer.razonSocial}
                  onChange={(e) => setEmployer({ ...employer, razonSocial: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-medium text-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">RFC</label>
                  <input
                    value={employer.rfc}
                    onChange={(e) => setEmployer({ ...employer, rfc: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-400 px-3 font-medium text-slate-950 uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Registro Patronal</label>
                  <input
                    value={employer.registroPatronal}
                    onChange={(e) => setEmployer({ ...employer, registroPatronal: e.target.value })}
                    className="w-full h-9 rounded-xl border border-slate-400 px-3 font-medium text-slate-950 uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Domicilio Fiscal</label>
                <input
                  value={employer.domicilioFiscal}
                  onChange={(e) => setEmployer({ ...employer, domicilioFiscal: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-medium text-slate-950"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 h-9 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              Guardar datos patronales
            </button>
          </form>
        )}
      </main>

      {/* Edit Employee Modal */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditedEmployee}
            className="bg-white rounded-2xl border border-slate-300 max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-950">
                Editar ficha · {editingEmp.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Cédula / Código</label>
                <input
                  value={editingEmp.employeeCode}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, employeeCode: e.target.value.toUpperCase() })
                  }
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950 uppercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">PIN / Contraseña</label>
                <input
                  value={editingEmp.pin ?? '1234'}
                  onChange={(e) => setEditingEmp({ ...editingEmp, pin: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-800 mb-1">Nombre completo</label>
                <input
                  value={editingEmp.name}
                  onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">CURP</label>
                <input
                  value={editingEmp.curp}
                  maxLength={18}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, curp: e.target.value.toUpperCase() })
                  }
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950 uppercase"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Puesto / Categoría</label>
                <input
                  value={editingEmp.role}
                  onChange={(e) => setEditingEmp({ ...editingEmp, role: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Sucursal asignada</label>
                <select
                  value={editingEmp.branchId}
                  onChange={(e) => setEditingEmp({ ...editingEmp, branchId: e.target.value })}
                  className="w-full h-9 rounded-xl border border-slate-400 px-2.5 font-semibold text-slate-950 bg-white"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Esquema / Bono</label>
                <select
                  value={editingEmp.scheme}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, scheme: e.target.value as WorkScheme })
                  }
                  className="w-full h-9 rounded-xl border border-slate-400 px-2.5 font-semibold text-slate-950 bg-white"
                >
                  <option value="reduced">Jornada Reducida</option>
                  <option value="overtime_bonus">Horas Extra / Bono</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Tope semanal (h)</label>
                <input
                  type="number"
                  value={editingEmp.weeklyLimitHours}
                  onChange={(e) =>
                    setEditingEmp({
                      ...editingEmp,
                      weeklyLimitHours: Number(e.target.value) || 46,
                    })
                  }
                  className="w-full h-9 rounded-xl border border-slate-400 px-3 font-semibold text-slate-950"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Estado</label>
                <select
                  value={editingEmp.active ? 'active' : 'inactive'}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, active: e.target.value === 'active' })
                  }
                  className="w-full h-9 rounded-xl border border-slate-400 px-2.5 font-semibold text-slate-950 bg-white"
                >
                  <option value="active">Activo</option>
                  <option value="inactive">Inactivo / Baja</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="px-4 h-9 rounded-xl border border-slate-400 text-xs font-bold text-slate-900 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 h-9 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
