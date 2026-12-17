'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BellRing,
  Camera,
  CheckCircle2,
  Clock,
  Coffee,
  FileWarning,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { formatDistance, haversineMeters } from '@/lib/geo';
import { computeWorkerWeekSeries } from '@/lib/hoursHelpers';
import { WorkerWeeklyChart } from '@/components/HoursCharts';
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
const WORKER_AUTH_KEY = 'checador:workerAuth';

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

  // Worker login state
  const [authedCode, setAuthedCode] = useState<string | null>(null);
  const [loginCode, setLoginCode] = useState('BS-001');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [qrBranchId, setQrBranchId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string>('');

  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [simulateInBranch, setSimulateInBranch] = useState(false);

  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [activeTab, setActiveTab] = useState<'punch' | 'history'>('punch');

  const [nowClock, setNowClock] = useState<string>('');
  const [todayStr, setTodayStr] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [overtimePopupOpen, setOvertimePopupOpen] = useState(false);
  const [autoCapAlert, setAutoCapAlert] = useState<{
    mode: 'overtime_started' | 'reduced_closed';
    hours: number;
  } | null>(null);
  const autoCapTriggeredRef = useRef<string | null>(null);

  // Incident form (15-day clarification)
  const [incDate, setIncDate] = useState('');
  const [incType, setIncType] = useState<IncidentType>('aclaracion_15d');
  const [incDesc, setIncDesc] = useState('');

  // Worker profile modal (photo + PIN)
  const [profileOpen, setProfileOpen] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
      const savedCode = window.localStorage.getItem(WORKER_AUTH_KEY);
      if (savedCode) {
        setAuthedCode(savedCode);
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
    if (!authedCode) return null;
    const q = authedCode.trim().toUpperCase();
    return (
      employees.find(
        (e) =>
          e.employeeCode.toUpperCase() === q ||
          e.curp.toUpperCase() === q ||
          e.id.toUpperCase() === q
      ) ?? null
    );
  }, [employees, authedCode]);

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

  const hasEntryToday = myTodayEvents.some((e) => e.eventType === 'entry');
  const hasExitToday = myTodayEvents.some((e) => e.eventType === 'exit');
  const hasOvertimeStartToday = myTodayEvents.some((e) => e.eventType === 'overtime_start');
  const hasOvertimeBonusToday = myTodayEvents.some((e) => e.eventType === 'overtime_bonus');

  const myIncidents = useMemo(() => {
    if (!activeEmployee) return [];
    return incidents.filter((i) => i.employeeId === activeEmployee.id);
  }, [incidents, activeEmployee]);

  const myWeeklyHours = activeEmployee ? weeklyHoursByEmployee[activeEmployee.id] ?? 0 : 0;
  const myWeekSeries = useMemo(() => {
    if (!activeEmployee || !todayStr) return [];
    return computeWorkerWeekSeries(activeEmployee, events, new Date(`${todayStr}T12:00:00`));
  }, [activeEmployee, events, todayStr]);
  const canUseOvertimeBonus = Boolean(
    activeEmployee &&
      activeEmployee.scheme === 'overtime_bonus' &&
      myWeeklyHours >= activeEmployee.weeklyLimitHours
  );

  // Automatic weekly hours cap check during active shift
  useEffect(() => {
    if (!activeEmployee || !targetBranch || !todayStr) return;
    if (!hasEntryToday || hasExitToday) return;
    if (myWeeklyHours < activeEmployee.weeklyLimitHours) return;

    const triggerKey = `${activeEmployee.id}:${todayStr}`;
    if (autoCapTriggeredRef.current === triggerKey) return;
    autoCapTriggeredRef.current = triggerKey;

    const coords = effectiveCoords ?? { lat: targetBranch.lat, lng: targetBranch.lng };

    (async () => {
      await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeCodeOrId: activeEmployee.employeeCode,
          branchId: targetBranch.id,
          eventType: 'exit',
          lat: coords.lat,
          lng: coords.lng,
          method: 'auto_cap',
          deviceId: deviceId || 'auto-cap',
          notes: `Salida ordinaria automática al cumplir ${activeEmployee.weeklyLimitHours}h semanales`,
          bypassGeofenceDemo: true,
        }),
      });

      if (activeEmployee.scheme === 'overtime_bonus') {
        await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeCodeOrId: activeEmployee.employeeCode,
            branchId: targetBranch.id,
            eventType: 'overtime_start',
            lat: coords.lat,
            lng: coords.lng,
            method: 'auto_cap',
            deviceId: deviceId || 'auto-cap',
            notes: 'Inicio automático de Bono / Horas Extra',
            bypassGeofenceDemo: true,
          }),
        });
        setAutoCapAlert({ mode: 'overtime_started', hours: activeEmployee.weeklyLimitHours });
      } else {
        setAutoCapAlert({ mode: 'reduced_closed', hours: activeEmployee.weeklyLimitHours });
      }
      await loadState();
    })();
  }, [
    activeEmployee,
    targetBranch,
    todayStr,
    hasEntryToday,
    hasExitToday,
    myWeeklyHours,
    effectiveCoords,
    deviceId,
    loadState,
  ]);

  // Periodic refresh every 30s while clocked in so weekly hours stay live
  useEffect(() => {
    if (!authedCode || !hasEntryToday) return;
    const interval = setInterval(() => {
      void loadState();
    }, 30000);
    return () => clearInterval(interval);
  }, [authedCode, hasEntryToday, loadState]);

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

  const handleWorkerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'worker',
          username: loginCode,
          password: loginPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Credenciales inválidas.');
      } else {
        setAuthedCode(data.employeeCode);
        window.localStorage.setItem(WORKER_AUTH_KEY, data.employeeCode);
        setLoginPin('');
        setFeedback(null);
      }
    } catch {
      setLoginError('Error de red al iniciar sesión.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handlePunch = async (eventType: AttendanceEventType) => {
    if (!activeEmployee || !targetBranch) {
      setFeedback({ type: 'err', text: 'Inicia sesión con tu cédula y PIN.' });
      return;
    }

    const coords = effectiveCoords;
    if (!coords) {
      setFeedback({
        type: 'err',
        text: 'Se requiere ubicación GPS activa (o activa "Simular GPS en sede" para pruebas).',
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
          overtime_start: 'Inicio de Bono / Horas Extra registrado',
          overtime_bonus: 'Cierre de Bono / Horas Extra registrado',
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

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeEmployee) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const size = Math.min(img.width, img.height);
        const sx = (img.width - size) / 2;
        const sy = (img.height - size) / 2;
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 160, 160);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const res = await fetch('/api/employees', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: activeEmployee.id, avatarUrl: dataUrl }),
        });
        if (res.ok) {
          setProfileMsg({ type: 'ok', text: 'Foto de perfil actualizada.' });
          await loadState();
        } else {
          setProfileMsg({ type: 'err', text: 'No se pudo guardar la foto.' });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee || !currentPinInput.trim() || !newPinInput.trim()) return;
    setProfileMsg(null);
    const res = await fetch('/api/employees', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: activeEmployee.id,
        currentPin: currentPinInput.trim(),
        pin: newPinInput.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setProfileMsg({ type: 'err', text: data.error || 'No se pudo cambiar el PIN.' });
    } else {
      setCurrentPinInput('');
      setNewPinInput('');
      setProfileMsg({ type: 'ok', text: 'PIN actualizado correctamente.' });
      await loadState();
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-12 text-slate-950">
      {/* Top Bar */}
      <header className="bg-slate-950 text-white px-4 py-3.5 sticky top-0 z-30 shadow-sm">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <span className="font-bold text-sm tracking-tight">Checador STPS · BarberShop</span>
            </div>
            <p className="text-[11px] text-slate-200">
              {employer?.razonSocial ?? 'Registro Electrónico DOF 16/12/2026'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {authedCode && (
              <button
                type="button"
                onClick={() => {
                  setAuthedCode(null);
                  window.localStorage.removeItem(WORKER_AUTH_KEY);
                  setFeedback(null);
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-700 border border-slate-700 transition-colors cursor-pointer"
              >
                Salir
              </button>
            )}
            <Link
              href="/admin"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 transition-colors"
            >
              Admin STPS
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        {!isOnline && (
          <div className="rounded-xl bg-amber-50 border border-amber-400 p-3 flex items-center gap-2.5 text-xs text-amber-950">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>Modo Contingencia (Plan B):</strong> Sin internet. Tus checadas se guardarán con hora exacta y se enviarán al reconectar.
            </span>
          </div>
        )}

        {qrBranchId && targetBranch && (
          <div className="rounded-xl bg-blue-50 border border-blue-300 p-3 flex items-center gap-2.5 text-xs text-blue-950">
            <QrCode className="w-4 h-4 shrink-0 text-blue-700" />
            <span>
              QR escaneado de sede: <strong>{targetBranch.name}</strong>
            </span>
          </div>
        )}

        {/* Worker Login Gate */}
        {!authedCode || !activeEmployee ? (
          <section className="bg-white rounded-2xl border border-slate-300 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h1 className="font-bold text-base text-slate-950">Acceso de Barbero</h1>
                <p className="text-xs text-slate-700">
                  Ingresa tu cédula (o CURP) y tu PIN personal para checar asistencia.
                </p>
              </div>
            </div>

            {loginError && (
              <div className="rounded-xl bg-rose-50 border border-rose-300 p-3 text-xs font-semibold text-rose-900">
                {loginError}
              </div>
            )}

            <form onSubmit={handleWorkerLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Cédula / Número de empleado o CURP
                </label>
                <input
                  type="text"
                  value={loginCode}
                  onChange={(e) => setLoginCode(e.target.value)}
                  placeholder="Ej. BS-001"
                  className="w-full h-11 rounded-xl border border-slate-400 px-3 text-sm font-semibold text-slate-950 placeholder:text-slate-500 uppercase focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  PIN / Contraseña
                </label>
                <input
                  type="password"
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  placeholder="••••"
                  className="w-full h-11 rounded-xl border border-slate-400 px-3 text-sm font-semibold text-slate-950 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loggingIn}
                className="w-full h-11 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {loggingIn ? 'Verificando...' : 'Entrar al Checador'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-700">
                Accesos de prueba (PIN: <code>1234</code>):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {employees.slice(0, 4).map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setLoginCode(emp.employeeCode);
                      setLoginPin('1234');
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200 cursor-pointer"
                  >
                    {emp.employeeCode} · {emp.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Authenticated Employee Card */}
            <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {activeEmployee.employeeCode} · Sesión Activa
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMsg(null);
                      setProfileOpen(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-[11px] font-bold text-slate-900 cursor-pointer"
                  >
                    <User className="w-3 h-3" /> Mi Perfil / PIN
                  </button>
                  <span className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                    {nowClock || '--:--:--'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-slate-100 border border-slate-300 p-3 flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  {activeEmployee.avatarUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={activeEmployee.avatarUrl}
                      alt={activeEmployee.name}
                      className="w-12 h-12 rounded-full object-cover border border-slate-400 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-slate-900 text-white font-bold text-sm flex items-center justify-center shrink-0">
                      {activeEmployee.name
                        .split(' ')
                        .slice(0, 2)
                        .map((n) => n[0])
                        .join('')}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-bold text-slate-950">{activeEmployee.name}</p>
                    <p className="text-xs font-medium text-slate-800">
                      {activeEmployee.role} · {targetBranch?.name}
                    </p>
                    <p className="text-[11px] font-mono font-semibold text-slate-700 mt-0.5">
                      CURP: {activeEmployee.curp}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <span
                    className={[
                      'inline-block text-[11px] font-bold px-2.5 py-1 rounded-full',
                      activeEmployee.scheme === 'overtime_bonus'
                        ? 'bg-blue-100 text-blue-900'
                        : 'bg-emerald-100 text-emerald-900',
                    ].join(' ')}
                  >
                    {activeEmployee.scheme === 'overtime_bonus'
                      ? 'Esquema Bono / Extra'
                      : `Jornada ${activeEmployee.weeklyLimitHours}h`}
                  </span>
                  <p className="text-[11px] font-mono font-bold text-slate-800">
                    Semana: {myWeeklyHours}h / {activeEmployee.weeklyLimitHours}h
                  </p>
                </div>
              </div>

              {hasOvertimeStartToday && !hasOvertimeBonusToday && (
                <div className="rounded-xl bg-blue-50 border border-blue-300 p-2.5 flex items-center gap-2 text-xs font-semibold text-blue-950">
                  <BellRing className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>
                    Cumpliste tus {activeEmployee.weeklyLimitHours}h semanales. Tu salida ordinaria se cerró automáticamente y estás sumando en <strong>Bono / Horas Extra</strong>.
                  </span>
                </div>
              )}
            </section>

            {/* GPS Anticheat Status */}
            <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin
                    className={`w-4 h-4 ${insideGeofence ? 'text-emerald-700' : 'text-rose-700'}`}
                  />
                  <span className="text-xs font-bold text-slate-900">
                    Geolocalización Antitrampa
                  </span>
                </div>
                <button
                  type="button"
                  onClick={requestGps}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800 hover:text-slate-950 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Actualizar GPS
                </button>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">
                  {gpsError
                    ? gpsError
                    : distanceMeters !== null && targetBranch
                    ? `Distancia a ${targetBranch.name}: ${formatDistance(distanceMeters)}`
                    : 'Obteniendo coordenadas GPS...'}
                </span>
                <span
                  className={[
                    'px-2.5 py-0.5 rounded-full text-[11px] font-bold',
                    insideGeofence ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900',
                  ].join(' ')}
                >
                  {insideGeofence ? 'En sede' : 'Fuera de sede'}
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px] text-slate-700">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Smartphone className="w-3.5 h-3.5" /> Equipo: <code>{deviceId || '...'}</code>
                </span>
                <button
                  type="button"
                  onClick={() => setSimulateInBranch((v) => !v)}
                  className={[
                    'px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-colors',
                    simulateInBranch
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-100 text-slate-900 border-slate-400 hover:bg-slate-200',
                  ].join(' ')}
                >
                  {simulateInBranch ? 'Demo GPS: En sede ✓' : 'Simular GPS en sede'}
                </button>
              </div>
            </section>

            {/* Sub-navigation: Checar vs Mis Registros */}
            <div className="grid grid-cols-2 gap-2 bg-slate-300/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('punch')}
                className={[
                  'py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                  activeTab === 'punch' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-800',
                ].join(' ')}
              >
                Checador (4 Botones)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={[
                  'py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                  activeTab === 'history' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-800',
                ].join(' ')}
              >
                Mis Registros (15 días)
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className={[
                  'rounded-xl p-3 text-xs font-semibold flex items-start gap-2 border',
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
                    : 'bg-rose-50 text-rose-950 border-rose-300',
                ].join(' ')}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {activeTab === 'punch' ? (
              <>
                <section className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handlePunch('entry')}
                    className="h-28 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 text-white p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <LogIn className="w-7 h-7" />
                    <span className="font-bold text-base">Entrada</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handlePunch(onLunchNow ? 'lunch_end' : 'lunch_start')}
                    className="h-28 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50 text-slate-950 p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <Coffee className="w-7 h-7" />
                    <span className="font-bold text-base">
                      {onLunchNow ? 'Fin Comida' : 'Comida'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handlePunch('exit')}
                    className="h-28 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] disabled:opacity-50 text-white p-4 flex flex-col items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <LogOut className="w-7 h-7" />
                    <span className="font-bold text-base">Salida</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting || !canUseOvertimeBonus}
                    onClick={() => setOvertimePopupOpen(true)}
                    className="h-28 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:bg-slate-300 disabled:text-slate-800 disabled:cursor-not-allowed text-white p-4 flex flex-col items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Award className="w-7 h-7" />
                    <span className="font-bold text-base">Bono / Extra</span>
                    <span className="text-[10px] font-semibold leading-tight text-center">
                      {activeEmployee.scheme !== 'overtime_bonus'
                        ? 'Solo personal asignado'
                        : myWeeklyHours < activeEmployee.weeklyLimitHours
                        ? `Requiere ${activeEmployee.weeklyLimitHours}h (${myWeeklyHours}h)`
                        : `Activo (${myWeeklyHours}h)`}
                    </span>
                  </button>
                </section>

                <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Checadas de hoy ({todayStr})
                  </h2>
                  {myTodayEvents.length === 0 ? (
                    <p className="text-xs font-medium text-slate-700">Aún no tienes registros hoy.</p>
                  ) : (
                    <ul className="divide-y divide-slate-200">
                      {myTodayEvents.map((ev) => (
                        <li key={ev.id} className="py-2 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-slate-950 capitalize">
                              {ev.eventType.replace('_', ' ')}
                            </span>
                            <span className="text-slate-700 ml-2 font-medium">
                              {ev.distanceMeters} m · {ev.method}
                            </span>
                          </div>
                          <span className="font-mono font-bold text-slate-950">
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

                {myWeekSeries.length > 0 && (
                  <WorkerWeeklyChart
                    series={myWeekSeries}
                    weeklyLimitHours={activeEmployee.weeklyLimitHours}
                  />
                )}
              </>
            ) : (
              <div className="space-y-4">
                <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Historial Inmutable (Derecho de consulta · 15 días)
                  </h2>
                  {myEvents.length === 0 ? (
                    <p className="text-xs font-medium text-slate-700">Sin registros recientes.</p>
                  ) : (
                    <ul className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
                      {myEvents.slice(0, 20).map((ev) => (
                        <li key={ev.id} className="py-2 text-xs flex items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-slate-950">
                              {ev.dateStr} · {ev.eventType.replace('_', ' ')}
                            </p>
                            <p className="text-[11px] text-slate-700 font-mono">
                              Sello: {ev.hash.slice(0, 12)} · {ev.branchName}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-slate-950 shrink-0">
                            {ev.serverTimestamp.slice(11, 16)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <FileWarning className="w-3.5 h-3.5" /> Solicitar aclaración / incidencia (15 días)
                  </h2>
                  <form onSubmit={handleIncidentSubmit} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={incDate}
                        onChange={(e) => setIncDate(e.target.value)}
                        className="h-9 rounded-lg border border-slate-400 px-2.5 text-xs text-slate-950 font-medium"
                      />
                      <select
                        value={incType}
                        onChange={(e) => setIncType(e.target.value as IncidentType)}
                        className="h-9 rounded-lg border border-slate-400 px-2.5 text-xs bg-white text-slate-950 font-medium"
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
                      className="w-full rounded-lg border border-slate-400 p-2.5 text-xs text-slate-950 placeholder:text-slate-600"
                      required
                    />
                    <button
                      type="submit"
                      className="w-full h-9 rounded-xl bg-slate-950 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                    >
                      Enviar aclaración
                    </button>
                  </form>

                  {myIncidents.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      {myIncidents.map((inc) => (
                        <div key={inc.id} className="text-[11px] bg-slate-100 rounded-lg p-2 flex justify-between gap-2 text-slate-900">
                          <span>
                            <strong>{inc.dateStr}</strong> · {inc.description}
                          </span>
                          <span className="font-bold uppercase text-slate-800 shrink-0">
                            {inc.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>

      {/* Worker Profile Modal (Photo + PIN + Read-only STPS data) */}
      {profileOpen && activeEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-300">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-950">Mi Perfil · {activeEmployee.name}</h3>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="text-slate-700 hover:text-slate-950 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {profileMsg && (
              <div
                className={[
                  'rounded-xl p-2.5 text-xs font-semibold border',
                  profileMsg.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
                    : 'bg-rose-50 text-rose-950 border-rose-300',
                ].join(' ')}
              >
                {profileMsg.text}
              </div>
            )}

            {/* Avatar Upload */}
            <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-100 border border-slate-300">
              {activeEmployee.avatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={activeEmployee.avatarUrl}
                  alt={activeEmployee.name}
                  className="w-16 h-16 rounded-full object-cover border border-slate-400 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-slate-900 text-white font-bold text-lg flex items-center justify-center shrink-0">
                  {activeEmployee.name
                    .split(' ')
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')}
                </div>
              )}
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-950">Foto de perfil</p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 text-white text-xs font-bold cursor-pointer hover:bg-slate-800">
                  <Camera className="w-3.5 h-3.5" /> Subir / tomar foto
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Read-only legal data */}
            <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900">
              <div>
                <span className="font-bold text-slate-700">Cédula:</span> {activeEmployee.employeeCode}
              </div>
              <div>
                <span className="font-bold text-slate-700">Puesto:</span> {activeEmployee.role}
              </div>
              <div className="col-span-2 font-mono">
                <span className="font-sans font-bold text-slate-700">CURP:</span> {activeEmployee.curp}
              </div>
              <div className="col-span-2">
                <span className="font-bold text-slate-700">Sede asignada:</span> {targetBranch?.name}
              </div>
            </div>

            {/* Change PIN Form */}
            <form onSubmit={handleChangePin} className="space-y-2.5 pt-2 border-t border-slate-200">
              <p className="text-xs font-bold text-slate-950">Cambiar mi PIN de acceso</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  value={currentPinInput}
                  onChange={(e) => setCurrentPinInput(e.target.value)}
                  placeholder="PIN actual"
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950"
                  required
                />
                <input
                  type="password"
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                  placeholder="Nuevo PIN"
                  className="h-9 rounded-xl border border-slate-400 px-3 text-xs font-semibold text-slate-950"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full h-9 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Actualizar PIN
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Auto Weekly Cap Notification Modal */}
      {autoCapAlert && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-300">
            <div className="flex items-center gap-2 text-blue-700">
              <BellRing className="w-6 h-6" />
              <h3 className="font-bold text-base text-slate-950">
                ¡Cumpliste tus {autoCapAlert.hours}h semanales!
              </h3>
            </div>
            <p className="text-xs text-slate-800 leading-relaxed">
              {autoCapAlert.mode === 'overtime_started'
                ? 'Tu salida ordinaria se registró automáticamente y desde este momento tu jornada está sumando en Bono / Horas Extra. Presiona "Bono / Extra" cuando termines tu turno.'
                : 'Tu salida ordinaria se registró automáticamente al alcanzar tu tope semanal de horas.'}
            </p>
            <button
              type="button"
              onClick={() => setAutoCapAlert(null)}
              className="w-full h-10 rounded-xl bg-slate-950 text-white text-xs font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}

      {/* Overtime / Bonus Confirmation Modal */}
      {overtimePopupOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-300">
            <div className="flex items-center gap-2 text-blue-700">
              <Award className="w-6 h-6" />
              <h3 className="font-bold text-base text-slate-950">Confirmar Bono / Horas Extra</h3>
            </div>
            <p className="text-xs text-slate-800 leading-relaxed">
              Al confirmar este botón registras tu cierre de turno bajo la modalidad de{' '}
              <strong>Horas Extraordinarias / Bono</strong> para nómina, quedando asentado con fecha,
              hora exacta y ubicación GPS conforme al DOF 16/12/2026.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOvertimePopupOpen(false)}
                className="flex-1 h-10 rounded-xl border border-slate-400 text-xs font-bold text-slate-900 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setOvertimePopupOpen(false);
                  void handlePunch('overtime_bonus');
                }}
                className="flex-1 h-10 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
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
