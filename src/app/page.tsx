'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Coffee,
  FileWarning,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { formatDistance, haversineMeters } from '@/lib/geo';
import type {
  AttendanceEvent,
  AttendanceEventType,
  Branch,
  Employee,
  EmployerInfo,
  IncidentRecord,
  IncidentType,
  PunchMethod,
} from '@/types/checador';

interface OfflineQueueItem {
  id: string;
  employeeCodeOrId: string;
  branchId?: string;
  eventType: AttendanceEventType;
  lat: number;
  lng: number;
  method: PunchMethod;
  deviceId: string;
  clientTimestamp: string;
}

const OFFLINE_QUEUE_KEY = 'checador:offlineQueue';
const DEVICE_ID_KEY = 'checador:deviceId';
const ACTIVE_CODE_KEY = 'checador:activeCode';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server-device';
  const existing = window.localStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const fresh = `dev-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(DEVICE_ID_KEY, fresh);
  return fresh;
}

export default function WorkerChecadorPage() {
  const [employer, setEmployer] = useState<EmployerInfo | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [events, setEvents] = useState<AttendanceEvent[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [weeklyHoursByEmployee, setWeeklyHoursByEmployee] = useState<Record<string, number>>({});

  const [codeInput, setCodeInput] = useState('BS-001');
  const [activeCode, setActiveCode] = useState<string>('BS-001');
  const [qrBranchId, setQrBranchId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string>('');

  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [simulateInBranch, setSimulateInBranch] = useState(false);

  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [activeTab, setActiveTab] = useState<'punch' | 'history'>('punch');

  const [nowClock, setNowClock] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [overtimePopupOpen, setOvertimePopupOpen] = useState(false);

  // Incident form (15-day clarification)
  const [incDate, setIncDate] = useState('');
  const [todayStr, setTodayStr] = useState('');
  const [incType, setIncType] = useState<IncidentType>('aclaracion_15d');
  const [incDesc, setIncDesc] = useState('');

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setEmployer(data.employer);
      setBranches(data.branches);
      setEmployees(data.employees);
      setEvents(data.events);
      setIncidents(data.incidents);
      setWeeklyHoursByEmployee(data.weeklyHoursByEmployee ?? {});
    } catch {
      // Offline fallback keeps existing state
    }
  }, []);

  const requestGps = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsError('Tu navegador no soporta geolocalización.');
      return;
    }
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsError(null);
      },
      () => {
        setGpsError('Activa el permiso de ubicación GPS para poder checar.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      setDeviceId(getOrCreateDeviceId());
      const savedCode = window.localStorage.getItem(ACTIVE_CODE_KEY);
      if (savedCode) {
        setCodeInput(savedCode);
        setActiveCode(savedCode);
      }
      const params = new URLSearchParams(window.location.search);
      const branchParam = params.get('branch');
      if (branchParam) setQrBranchId(branchParam);

      const savedQueue = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
      if (savedQueue) {
        try {
          setOfflineQueue(JSON.parse(savedQueue));
        } catch {
          // Ignore
        }
      }

      setIsOnline(navigator.onLine);
      const today = new Date().toISOString().slice(0, 10);
      setTodayStr(today);
      setIncDate((prev) => prev || today);
      void loadState();
      requestGps();
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const timer = setInterval(() => {
      setNowClock(
        new Date().toLocaleTimeString('es-MX', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    }, 1000);

    return () => {
      clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadState, requestGps]);

  const activeEmployee = useMemo(() => {
    const q = activeCode.trim().toUpperCase();
    return (
      employees.find(
        (e) =>
          e.employeeCode.toUpperCase() === q ||
          e.curp.toUpperCase() === q ||
          e.id.toUpperCase() === q
      ) ?? null
    );
  }, [employees, activeCode]);

  const targetBranch = useMemo(() => {
    if (qrBranchId) {
      const qrB = branches.find((b) => b.id === qrBranchId);
      if (qrB) return qrB;
    }
    if (activeEmployee) {
      return branches.find((b) => b.id === activeEmployee.branchId) ?? branches[0] ?? null;
    }
    return branches[0] ?? null;
  }, [branches, activeEmployee, qrBranchId]);

  const effectiveCoords = useMemo(() => {
    if (simulateInBranch && targetBranch) {
      return { lat: targetBranch.lat, lng: targetBranch.lng };
    }
    return gpsCoords;
  }, [simulateInBranch, targetBranch, gpsCoords]);

  const distanceMeters = useMemo(() => {
    if (!effectiveCoords || !targetBranch) return null;
    return haversineMeters(
      effectiveCoords.lat,
      effectiveCoords.lng,
      targetBranch.lat,
      targetBranch.lng
    );
  }, [effectiveCoords, targetBranch]);

  const insideGeofence =
    distanceMeters !== null &&
    targetBranch !== null &&
    distanceMeters <= targetBranch.geofenceRadiusM;

  const myEvents = useMemo(() => {
    if (!activeEmployee) return [];
    return [...events]
      .filter((e) => e.employeeId === activeEmployee.id)
      .sort((a, b) => b.serverTimestamp.localeCompare(a.serverTimestamp));
  }, [events, activeEmployee]);

  const myTodayEvents = useMemo(
    () => (todayStr ? myEvents.filter((e) => e.dateStr === todayStr) : []),
    [myEvents, todayStr]
  );

  const onLunchNow = useMemo(() => {
    const starts = myTodayEvents.filter((e) => e.eventType === 'lunch_start').length;
    const ends = myTodayEvents.filter((e) => e.eventType === 'lunch_end').length;
    return starts > ends;
  }, [myTodayEvents]);

  const myIncidents = useMemo(() => {
    if (!activeEmployee) return [];
    return incidents.filter((i) => i.employeeId === activeEmployee.id);
  }, [incidents, activeEmployee]);

  const myWeeklyHours = activeEmployee ? weeklyHoursByEmployee[activeEmployee.id] ?? 0 : 0;
  const canUseOvertimeBonus = Boolean(
    activeEmployee &&
      activeEmployee.scheme === 'overtime_bonus' &&
      myWeeklyHours >= activeEmployee.weeklyLimitHours
  );

  const syncOfflineQueue = useCallback(async () => {
    if (!isOnline || offlineQueue.length === 0) return;
    const remaining: OfflineQueueItem[] = [];
    let syncedCount = 0;

    for (const item of offlineQueue) {
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (res.ok) {
          syncedCount += 1;
        } else {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }

    setOfflineQueue(remaining);
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    if (syncedCount > 0) {
      setFeedback({
        type: 'ok',
        text: `Plan B offline: ${syncedCount} checada(s) sincronizada(s) con su hora original.`,
      });
      void loadState();
    }
  }, [isOnline, offlineQueue, loadState]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      void Promise.resolve().then(() => syncOfflineQueue());
    }
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const handlePunch = async (eventType: AttendanceEventType) => {
    if (!activeEmployee || !targetBranch) {
      setFeedback({ type: 'err', text: 'Ingresa una cédula o número de empleado válido.' });
      return;
    }

    const coords = effectiveCoords;
    if (!coords) {
      setFeedback({
        type: 'err',
        text: 'Se requiere ubicación GPS activa (o activa "Simular en sede" para pruebas).',
      });
      requestGps();
      return;
    }

    if (!insideGeofence) {
      setFeedback({
        type: 'err',
        text: `Bloqueado por antitrampa GPS: estás a ${formatDistance(
          distanceMeters ?? 9999
        )} de ${targetBranch.name} (máx ${targetBranch.geofenceRadiusM} m).`,
      });
      return;
    }

    const method: PunchMethod = qrBranchId ? 'qr' : 'app';

    if (!isOnline) {
      const queued: OfflineQueueItem = {
        id: `off-${Date.now()}`,
        employeeCodeOrId: activeEmployee.employeeCode,
        branchId: targetBranch.id,
        eventType,
        lat: coords.lat,
        lng: coords.lng,
        method: 'offline_sync',
        deviceId,
        clientTimestamp: new Date().toISOString(),
      };
      const next = [...offlineQueue, queued];
      setOfflineQueue(next);
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
      setFeedback({
        type: 'ok',
        text: 'Sin internet: registro guardado en Plan B offline y se sincronizará automáticamente.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeCodeOrId: activeEmployee.employeeCode,
          branchId: targetBranch.id,
          eventType,
          lat: coords.lat,
          lng: coords.lng,
          method,
          deviceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'No se pudo registrar la checada.' });
      } else {
        const labels: Record<AttendanceEventType, string> = {
          entry: 'Entrada registrada',
          lunch_start: 'Inicio de comida registrado',
          lunch_end: 'Regreso de comida registrado',
          exit: 'Salida ordinaria registrada',
          overtime_bonus: 'Bono / Horas Extra registradas',
        };
        setFeedback({
          type: 'ok',
          text: `${labels[eventType]} · ${new Date(data.serverTimestamp).toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
          })} · Sello ${data.hash.slice(0, 8)}`,
        });
        await loadState();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Error de conexión al registrar.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee || !incDesc.trim()) return;
    const res = await fetch('/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: activeEmployee.id,
        dateStr: incDate,
        type: incType,
        description: incDesc.trim(),
      }),
    });
    if (res.ok) {
      setIncDesc('');
      setFeedback({
        type: 'ok',
        text: 'Aclaración enviada (plazo legal 15 días). El historial original permanece inalterado.',
      });
      await loadState();
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* Top Bar */}
      <header className="bg-slate-900 text-white px-4 py-3.5 sticky top-0 z-30 shadow-sm">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <span className="font-bold text-sm tracking-tight">Checador STPS · BarberShop</span>
            </div>
            <p className="text-[11px] text-slate-300">
              {employer?.razonSocial ?? 'Registro Electrónico DOF 16/12/2026'}
            </p>
          </div>
          <Link
            href="/admin"
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
          >
            Admin STPS
          </Link>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {/* Offline / QR Banner */}
        {!isOnline && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 flex items-center gap-2.5 text-xs text-amber-900">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>Modo Contingencia (Plan B):</strong> Sin internet. Tus checadas se guardarán con hora exacta y se enviarán al reconectar.
            </span>
          </div>
        )}

        {qrBranchId && targetBranch && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 flex items-center gap-2.5 text-xs text-blue-900">
            <QrCode className="w-4 h-4 shrink-0 text-blue-600" />
            <span>
              QR escaneado de sede: <strong>{targetBranch.name}</strong>
            </span>
          </div>
        )}

        {/* Employee Identification Card */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              1. Identificación (Cédula / CURP)
            </span>
            <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
              {nowClock || '--:--:--'}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveCode(codeInput);
              window.localStorage.setItem(ACTIVE_CODE_KEY, codeInput.trim().toUpperCase());
              setFeedback(null);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Ej. BS-001 o CURP"
              className="flex-1 h-10 rounded-xl border border-slate-300 px-3 text-sm font-medium uppercase focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <button
              type="submit"
              className="px-4 h-10 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Validar
            </button>
          </form>

          {/* Quick Demo Chips */}
          <div className="flex flex-wrap gap-1.5">
            {employees.slice(0, 4).map((emp) => (
              <button
                key={emp.id}
                type="button"
                onClick={() => {
                  setCodeInput(emp.employeeCode);
                  setActiveCode(emp.employeeCode);
                  window.localStorage.setItem(ACTIVE_CODE_KEY, emp.employeeCode);
                  setFeedback(null);
                }}
                className={[
                  'px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                  activeEmployee?.id === emp.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100',
                ].join(' ')}
              >
                {emp.employeeCode} · {emp.name.split(' ')[0]}
              </button>
            ))}
          </div>

          {activeEmployee ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">{activeEmployee.name}</p>
                <p className="text-xs text-slate-600">
                  {activeEmployee.role} · {targetBranch?.name}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  CURP: {activeEmployee.curp}
                </p>
              </div>
              <span
                className={[
                  'text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0',
                  activeEmployee.scheme === 'overtime_bonus'
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-emerald-100 text-emerald-800',
                ].join(' ')}
              >
                {activeEmployee.scheme === 'overtime_bonus'
                  ? 'Esquema Horas Extra'
                  : `Jornada ${activeEmployee.weeklyLimitHours}h`}
              </span>
            </div>
          ) : (
            <p className="text-xs text-rose-600 font-medium">
              No se encontró trabajador con esa cédula o CURP.
            </p>
          )}
        </section>

        {/* GPS Anticheat Status */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin
                className={`w-4 h-4 ${insideGeofence ? 'text-emerald-600' : 'text-rose-600'}`}
              />
              <span className="text-xs font-semibold text-slate-800">
                Geolocalización Antitrampa
              </span>
            </div>
            <button
              type="button"
              onClick={requestGps}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Actualizar GPS
            </button>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600">
              {gpsError
                ? gpsError
                : distanceMeters !== null && targetBranch
                ? `Distancia a ${targetBranch.name}: ${formatDistance(distanceMeters)}`
                : 'Obteniendo coordenadas GPS...'}
            </span>
            <span
              className={[
                'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                insideGeofence ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800',
              ].join(' ')}
            >
              {insideGeofence ? 'En sede' : 'Fuera de sede'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5" /> Equipo: <code>{deviceId || '...'}</code>
            </span>
            <button
              type="button"
              onClick={() => setSimulateInBranch((v) => !v)}
              className={[
                'px-2.5 py-1 rounded-lg font-semibold border cursor-pointer transition-colors',
                simulateInBranch
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100',
              ].join(' ')}
            >
              {simulateInBranch ? 'Demo GPS: En sede ✓' : 'Simular GPS en sede'}
            </button>
          </div>
        </section>

        {/* Sub-navigation: Checar vs Mis Registros */}
        <div className="grid grid-cols-2 gap-2 bg-slate-200/70 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('punch')}
            className={[
              'py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
              activeTab === 'punch' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600',
            ].join(' ')}
          >
            Checador (4 Botones)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={[
              'py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
              activeTab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600',
            ].join(' ')}
          >
            Mis Registros (15 días)
          </button>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            className={[
              'rounded-xl p-3 text-xs font-medium flex items-start gap-2 border',
              feedback.type === 'ok'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200',
            ].join(' ')}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {activeTab === 'punch' ? (
          <>
            {/* 4 Main Buttons */}
            <section className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting || !activeEmployee}
                onClick={() => handlePunch('entry')}
                className="h-28 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 text-white p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <LogIn className="w-7 h-7" />
                <span className="font-bold text-base">Entrada</span>
              </button>

              <button
                type="button"
                disabled={submitting || !activeEmployee}
                onClick={() => handlePunch(onLunchNow ? 'lunch_end' : 'lunch_start')}
                className="h-28 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50 text-white p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Coffee className="w-7 h-7" />
                <span className="font-bold text-base">
                  {onLunchNow ? 'Fin Comida' : 'Comida'}
                </span>
              </button>

              <button
                type="button"
                disabled={submitting || !activeEmployee}
                onClick={() => handlePunch('exit')}
                className="h-28 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] disabled:opacity-50 text-white p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <LogOut className="w-7 h-7" />
                <span className="font-bold text-base">Salida</span>
              </button>

              <button
                type="button"
                disabled={submitting || !activeEmployee || !canUseOvertimeBonus}
                onClick={() => setOvertimePopupOpen(true)}
                className="h-28 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white p-4 flex flex-col items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Award className="w-7 h-7" />
                <span className="font-bold text-base">Bono / Extra</span>
                <span className="text-[10px] font-medium leading-tight text-center opacity-90">
                  {!activeEmployee
                    ? '—'
                    : activeEmployee.scheme !== 'overtime_bonus'
                    ? 'Solo personal asignado'
                    : myWeeklyHours < activeEmployee.weeklyLimitHours
                    ? `Requiere ${activeEmployee.weeklyLimitHours}h (${myWeeklyHours}h)`
                    : `Desbloqueado (${myWeeklyHours}h)`}
                </span>
              </button>
            </section>

            {/* Today's Punches */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Checadas de hoy ({todayStr})
              </h2>
              {myTodayEvents.length === 0 ? (
                <p className="text-xs text-slate-500">Aún no tienes registros hoy.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {myTodayEvents.map((ev) => (
                    <li key={ev.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 capitalize">
                          {ev.eventType.replace('_', ' ')}
                        </span>
                        <span className="text-slate-500 ml-2">
                          {ev.distanceMeters} m · {ev.method}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-slate-800">
                        {new Date(ev.serverTimestamp).toLocaleTimeString('es-MX', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : (
          <div className="space-y-4">
            {/* Immutable History (15-day consultation right) */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Historial Inmutable (Derecho de consulta · 15 días)
              </h2>
              {myEvents.length === 0 ? (
                <p className="text-xs text-slate-500">Sin registros recientes.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {myEvents.slice(0, 20).map((ev) => (
                    <li key={ev.id} className="py-2 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {ev.dateStr} · {ev.eventType.replace('_', ' ')}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          Sello: {ev.hash.slice(0, 12)} · {ev.branchName}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-slate-800 shrink-0">
                        {ev.serverTimestamp.slice(11, 16)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 15-day Clarification / Incident Request */}
            <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileWarning className="w-3.5 h-3.5" /> Solicitar aclaración / incidencia (15 días)
              </h2>
              <form onSubmit={handleIncidentSubmit} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={incDate}
                    onChange={(e) => setIncDate(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                  <select
                    value={incType}
                    onChange={(e) => setIncType(e.target.value as IncidentType)}
                    className="h-9 rounded-lg border border-slate-300 px-2.5 text-xs bg-white"
                  >
                    <option value="aclaracion_15d">Aclaración de horario</option>
                    <option value="omision_marcaje">Omisión de marcaje</option>
                    <option value="falla_tecnica">Falla técnica / luz</option>
                    <option value="incapacidad">Incapacidad</option>
                    <option value="vacaciones">Vacaciones</option>
                  </select>
                </div>
                <textarea
                  value={incDesc}
                  onChange={(e) => setIncDesc(e.target.value)}
                  rows={2}
                  placeholder="Describe brevemente el motivo de tu aclaración..."
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                  required
                />
                <button
                  type="submit"
                  className="w-full h-9 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  Enviar aclaración
                </button>
              </form>

              {myIncidents.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  {myIncidents.map((inc) => (
                    <div key={inc.id} className="text-[11px] bg-slate-50 rounded-lg p-2 flex justify-between gap-2">
                      <span>
                        <strong>{inc.dateStr}</strong> · {inc.description}
                      </span>
                      <span className="font-semibold uppercase text-slate-600 shrink-0">
                        {inc.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Overtime / Bonus Confirmation Modal */}
      {overtimePopupOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-blue-700">
              <Award className="w-6 h-6" />
              <h3 className="font-bold text-base">Confirmar Bono / Horas Extra</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Al confirmar este botón registras tu cierre de jornada bajo la modalidad de{' '}
              <strong>Horas Extraordinarias / Bono</strong> para nómina, quedando asentado con fecha,
              hora exacta y ubicación GPS conforme al DOF 16/12/2026.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOvertimePopupOpen(false)}
                className="flex-1 h-10 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setOvertimePopupOpen(false);
                  void handlePunch('overtime_bonus');
                }}
                className="flex-1 h-10 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
              >
                Confirmar y Registrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
