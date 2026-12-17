import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { haversineMeters } from '@/lib/geo';
import { getSupabaseClient } from '@/lib/supabaseClient';
import type {
  AttendanceEvent,
  AttendanceEventType,
  Branch,
  DailySummaryRow,
  Employee,
  EmployerInfo,
  IncidentRecord,
  PunchMethod,
} from '@/types/checador';

export const EMPLOYER_DEFAULT: EmployerInfo = {
  razonSocial: 'Barber Shop México S.A. de C.V.',
  rfc: 'BSM210415K89',
  registroPatronal: 'Y60-48291-10-4',
  domicilioFiscal: 'Calle Recreo 145, Col. del Valle Sur, Benito Juárez, 03104 CDMX',
};

export const BRANCHES_SEED: Branch[] = [
  {
    id: 'recreo',
    name: 'Barber Shop Recreo',
    address: 'Calle Recreo 145, Col. del Valle Sur, Benito Juárez, 03104 CDMX',
    openHours: 'Mar – Dom: 10:00 – 20:00',
    lat: 19.3727928,
    lng: -99.1769704,
    geofenceRadiusM: 120,
  },
  {
    id: 'tlalpan',
    name: 'Barber Shop Patio Tlalpan',
    address: 'C.C. Patio Tlalpan · Av. Insurgentes Sur 4177, Tlalpan, 14420 CDMX',
    openHours: 'Lun – Dom: 10:00 – 20:00',
    lat: 19.2838669,
    lng: -99.1761433,
    geofenceRadiusM: 120,
  },
  {
    id: 'satelite',
    name: 'Liverpool Satélite',
    address: 'Plaza Satélite · Cto. Centro Comercial 2251, Naucalpan, 53100 Edo. Méx.',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.5102499,
    lng: -99.2342176,
    geofenceRadiusM: 120,
  },
  {
    id: 'polanco',
    name: 'Liverpool Polanco',
    address: 'Calz. Gral. Mariano Escobedo 425, Polanco, Miguel Hidalgo, CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.4335363,
    lng: -99.1826118,
    geofenceRadiusM: 120,
  },
  {
    id: 'santafe',
    name: 'Liverpool Santa Fe',
    address: 'Centro Santa Fe · Vasco de Quiroga 3800, Cuajimalpa, 05348 CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.3611003,
    lng: -99.2735972,
    geofenceRadiusM: 120,
  },
  {
    id: 'perisur',
    name: 'Liverpool Perisur',
    address: 'Perisur · Periférico Sur 4690, Jardines del Pedregal, Coyoacán, 04500 CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.3041714,
    lng: -99.188251,
    geofenceRadiusM: 120,
  },
  {
    id: 'mitikah',
    name: 'Liverpool Mitikah',
    address: 'C.C. Mitikah · Av. Río Churubusco 601, Xoco, Benito Juárez, 03330 CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.3605421,
    lng: -99.1676335,
    geofenceRadiusM: 120,
  },
  {
    id: 'tezontle',
    name: 'Liverpool Tezontle',
    address: 'Parque Tezontle · Canal de Tezontle 851, Iztapalapa, CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.3835608,
    lng: -99.0829748,
    geofenceRadiusM: 120,
  },
  {
    id: 'insurgentes',
    name: 'Liverpool Insurgentes',
    address: 'Galerías Insurgentes · Av. Insurgentes Sur 1310, Col. del Valle, 03100 CDMX',
    openHours: 'Lun – Dom: 11:00 – 21:00',
    lat: 19.3736,
    lng: -99.1779,
    geofenceRadiusM: 120,
  },
];

export const EMPLOYEES_SEED: Employee[] = [
  {
    id: 'emp-1',
    employeeCode: 'BS-001',
    curp: 'SIMA940312HDFRLR05',
    name: 'Mateo Silva',
    role: 'Barbero Senior',
    branchId: 'recreo',
    scheme: 'overtime_bonus',
    weeklyLimitHours: 46,
    dailyLimitHours: 8,
    pin: '1234',
    active: true,
  },
  {
    id: 'emp-2',
    employeeCode: 'BS-002',
    curp: 'RUGC920821HDFRRL01',
    name: 'Carlos Ruiz',
    role: 'Barbero Especialista',
    branchId: 'recreo',
    scheme: 'reduced',
    weeklyLimitHours: 46,
    dailyLimitHours: 8,
    pin: '1234',
    active: true,
  },
  {
    id: 'emp-3',
    employeeCode: 'BS-003',
    curp: 'VEGD951104HDFGDR08',
    name: 'Diego Vega',
    role: 'Barbero Senior',
    branchId: 'polanco',
    scheme: 'overtime_bonus',
    weeklyLimitHours: 46,
    dailyLimitHours: 8,
    pin: '1234',
    active: true,
  },
  {
    id: 'emp-4',
    employeeCode: 'BS-004',
    curp: 'MEHL960618MDFRSL03',
    name: 'Luis Hernández',
    role: 'Barbero',
    branchId: 'satelite',
    scheme: 'reduced',
    weeklyLimitHours: 46,
    dailyLimitHours: 8,
    pin: '1234',
    active: true,
  },
  {
    id: 'emp-5',
    employeeCode: 'BS-005',
    curp: 'ORGA910129HDFRRA09',
    name: 'Andrés Ortega',
    role: 'Barbero',
    branchId: 'mitikah',
    scheme: 'overtime_bonus',
    weeklyLimitHours: 46,
    dailyLimitHours: 8,
    pin: '1234',
    active: true,
  },
  {
    id: 'emp-6',
    employeeCode: 'BS-006',
    curp: 'CASJ970910HDFRSL02',
    name: 'Javier Castro',
    role: 'Barbero',
    branchId: 'perisur',
    scheme: 'reduced',
    weeklyLimitHours: 40,
    dailyLimitHours: 7,
    pin: '1234',
    active: true,
  },
];

function computeEventHash(
  prevHash: string,
  employeeCurp: string,
  eventType: AttendanceEventType,
  serverTimestamp: string,
  lat: number,
  lng: number
): string {
  return crypto
    .createHash('sha256')
    .update(`${prevHash}|${employeeCurp}|${eventType}|${serverTimestamp}|${lat}|${lng}`)
    .digest('hex')
    .slice(0, 24);
}

function buildSeedEvents(): AttendanceEvent[] {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yStr = yesterday.toISOString().slice(0, 10);

  const seedSpecs: Array<{
    emp: Employee;
    branch: Branch;
    eventType: AttendanceEventType;
    hour: number;
    minute: number;
    method: PunchMethod;
  }> = [
    { emp: EMPLOYEES_SEED[0], branch: BRANCHES_SEED[0], eventType: 'entry', hour: 11, minute: 0, method: 'qr' },
    { emp: EMPLOYEES_SEED[0], branch: BRANCHES_SEED[0], eventType: 'lunch_start', hour: 15, minute: 0, method: 'app' },
    { emp: EMPLOYEES_SEED[0], branch: BRANCHES_SEED[0], eventType: 'lunch_end', hour: 16, minute: 0, method: 'app' },
    { emp: EMPLOYEES_SEED[0], branch: BRANCHES_SEED[0], eventType: 'overtime_bonus', hour: 20, minute: 35, method: 'app' },
    { emp: EMPLOYEES_SEED[1], branch: BRANCHES_SEED[0], eventType: 'entry', hour: 11, minute: 4, method: 'app' },
    { emp: EMPLOYEES_SEED[1], branch: BRANCHES_SEED[0], eventType: 'lunch_start', hour: 14, minute: 30, method: 'app' },
    { emp: EMPLOYEES_SEED[1], branch: BRANCHES_SEED[0], eventType: 'lunch_end', hour: 15, minute: 30, method: 'app' },
    { emp: EMPLOYEES_SEED[1], branch: BRANCHES_SEED[0], eventType: 'exit', hour: 20, minute: 2, method: 'app' },
    { emp: EMPLOYEES_SEED[2], branch: BRANCHES_SEED[3], eventType: 'entry', hour: 10, minute: 58, method: 'qr' },
    { emp: EMPLOYEES_SEED[2], branch: BRANCHES_SEED[3], eventType: 'lunch_start', hour: 15, minute: 10, method: 'app' },
    { emp: EMPLOYEES_SEED[2], branch: BRANCHES_SEED[3], eventType: 'lunch_end', hour: 16, minute: 10, method: 'app' },
    { emp: EMPLOYEES_SEED[2], branch: BRANCHES_SEED[3], eventType: 'exit', hour: 20, minute: 5, method: 'app' },
  ];

  const events: AttendanceEvent[] = [];
  let prevHash = 'GENESIS_DOF_16122026';

  seedSpecs.forEach((spec, idx) => {
    const ts = `${yStr}T${String(spec.hour).padStart(2, '0')}:${String(spec.minute).padStart(2, '0')}:00.000Z`;
    const hash = computeEventHash(prevHash, spec.emp.curp, spec.eventType, ts, spec.branch.lat, spec.branch.lng);
    events.push({
      id: `evt-seed-${idx + 1}`,
      prevHash,
      hash,
      employeeId: spec.emp.id,
      employeeCode: spec.emp.employeeCode,
      employeeName: spec.emp.name,
      employeeCurp: spec.emp.curp,
      employeeRole: spec.emp.role,
      branchId: spec.branch.id,
      branchName: spec.branch.name,
      eventType: spec.eventType,
      serverTimestamp: ts,
      clientTimestamp: ts,
      dateStr: yStr,
      lat: spec.branch.lat,
      lng: spec.branch.lng,
      distanceMeters: 14,
      geofenceVerified: true,
      method: spec.method,
      deviceId: `seed-dev-${spec.emp.id}`,
    });
    prevHash = hash;
  });

  return events;
}

class ChecadorDB {
  employer: EmployerInfo = { ...EMPLOYER_DEFAULT };
  branches: Branch[] = [...BRANCHES_SEED];
  employees: Employee[] = [...EMPLOYEES_SEED];
  events: AttendanceEvent[] = buildSeedEvents();
  incidents: IncidentRecord[] = [
    {
      id: 'inc-seed-1',
      employeeId: 'emp-4',
      employeeName: 'Luis Hernández',
      employeeCurp: 'MEHL960618MDFRSL03',
      branchId: 'satelite',
      dateStr: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      type: 'aclaracion_15d',
      description: 'Olvidé registrar regreso de comida; permanecí en silla asignada.',
      status: 'pending',
      createdAt: new Date(Date.now() - 43200000).toISOString(),
    },
  ];
}

const DB_FILE = path.join(process.cwd(), '.data', 'checador-db.json');
let instance: ChecadorDB | null = null;

export function getChecadorDB(): ChecadorDB {
  if (!instance) {
    const fresh = new ChecadorDB();
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<ChecadorDB>;
        Object.assign(fresh, parsed);
      }
    } catch {
      // Fallback to in-memory seed
    }
    instance = fresh;
  }
  return instance;
}

export function saveChecadorDB(): void {
  if (!instance) return;
  try {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(instance, null, 2), 'utf-8');
  } catch {
    // Graceful fallback on read-only serverless file systems
  }
}

export interface AppendAttendanceInput {
  employeeCodeOrId: string;
  branchId?: string;
  eventType: AttendanceEventType;
  lat: number;
  lng: number;
  method: PunchMethod;
  deviceId: string;
  clientTimestamp?: string;
  notes?: string;
  bypassGeofenceDemo?: boolean;
}

export function appendAttendanceEvent(input: AppendAttendanceInput): {
  ok: boolean;
  error?: string;
  event?: AttendanceEvent;
  distanceMeters?: number;
} {
  const db = getChecadorDB();
  const normalizedCode = input.employeeCodeOrId.trim().toUpperCase();
  const empIdx = db.employees.findIndex(
    (e) =>
      e.active &&
      (e.id.toUpperCase() === normalizedCode ||
        e.employeeCode.toUpperCase() === normalizedCode ||
        e.curp.toUpperCase() === normalizedCode)
  );

  if (empIdx === -1) {
    return { ok: false, error: 'Cédula, CURP o número de empleado no encontrado o inactivo.' };
  }

  const employee = db.employees[empIdx];

  if (input.eventType === 'overtime_bonus') {
    if (employee.scheme !== 'overtime_bonus') {
      return {
        ok: false,
        error:
          'No estás asignado al esquema de Bono / Horas Extra en el panel administrativo.',
      };
    }
    const weeklyWorked = computeWeeklyWorkedHours(employee.id, db.events);
    if (weeklyWorked < employee.weeklyLimitHours) {
      return {
        ok: false,
        error: `El botón Bono / Horas Extra se activa al cumplir tus ${employee.weeklyLimitHours}h semanales (llevas ${weeklyWorked}h).`,
      };
    }
  }

  // Device binding anti-buddy-punching check
  if (employee.boundDeviceId && employee.boundDeviceId !== input.deviceId) {
    return {
      ok: false,
      error:
        'Este trabajador ya tiene otro dispositivo vinculado. Pide al administrador desvincular el equipo si cambiaste de teléfono.',
    };
  }

  // Prevent another employee from punching on the exact same phone unless admin unbound it
  const otherEmployeeSameDevice = db.employees.find(
    (e) => e.id !== employee.id && e.boundDeviceId === input.deviceId
  );
  if (otherEmployeeSameDevice) {
    return {
      ok: false,
      error: `Este teléfono ya está vinculado a ${otherEmployeeSameDevice.name} (${otherEmployeeSameDevice.employeeCode}). No se permite checar por terceros.`,
    };
  }

  const branch =
    db.branches.find((b) => b.id === (input.branchId || employee.branchId)) ??
    db.branches.find((b) => b.id === employee.branchId) ??
    db.branches[0];

  const distanceMeters = haversineMeters(input.lat, input.lng, branch.lat, branch.lng);
  const geofenceVerified = distanceMeters <= branch.geofenceRadiusM;

  if (!geofenceVerified && !input.bypassGeofenceDemo) {
    return {
      ok: false,
      distanceMeters,
      error: `Estás a ${distanceMeters} m de ${branch.name} (máximo permitido: ${branch.geofenceRadiusM} m). Acércate a la sucursal para checar.`,
    };
  }

  // Bind device on first valid punch
  if (!employee.boundDeviceId) {
    db.employees[empIdx] = { ...employee, boundDeviceId: input.deviceId };
  }

  const serverTimestamp =
    input.method === 'offline_sync' && input.clientTimestamp
      ? input.clientTimestamp
      : new Date().toISOString();
  const dateStr = serverTimestamp.slice(0, 10);
  const prevHash =
    db.events.length > 0 ? db.events[db.events.length - 1].hash : 'GENESIS_DOF_16122026';

  const hash = computeEventHash(
    prevHash,
    employee.curp,
    input.eventType,
    serverTimestamp,
    input.lat,
    input.lng
  );

  const created: AttendanceEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    prevHash,
    hash,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    employeeCurp: employee.curp,
    employeeRole: employee.role,
    branchId: branch.id,
    branchName: branch.name,
    eventType: input.eventType,
    serverTimestamp,
    clientTimestamp: input.clientTimestamp || serverTimestamp,
    dateStr,
    lat: input.lat,
    lng: input.lng,
    distanceMeters,
    geofenceVerified,
    method: input.method,
    deviceId: input.deviceId,
    notes: input.notes,
  };

  db.events.push(created);
  saveChecadorDB();
  return { ok: true, event: created, distanceMeters };
}

export function computeWeeklyWorkedHours(
  employeeId: string,
  events: AttendanceEvent[],
  referenceDate: Date = new Date()
): number {
  const dayOfWeek = (referenceDate.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(referenceDate);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(referenceDate.getDate() - dayOfWeek);
  const mondayStr = monday.toISOString().slice(0, 10);
  const todayStr = referenceDate.toISOString().slice(0, 10);

  const empEvents = events.filter(
    (e) => e.employeeId === employeeId && e.dateStr >= mondayStr && e.dateStr <= todayStr
  );

  const byDate = new Map<string, AttendanceEvent[]>();
  for (const ev of empEvents) {
    const arr = byDate.get(ev.dateStr) ?? [];
    arr.push(ev);
    byDate.set(ev.dateStr, arr);
  }

  let totalHours = 0;
  for (const [dateStr, dayEvts] of byDate.entries()) {
    const sorted = [...dayEvts].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
    const entry = sorted.find((e) => e.eventType === 'entry');
    if (!entry) continue;

    const lunchStart = sorted.find((e) => e.eventType === 'lunch_start');
    const lunchEnd = sorted.find((e) => e.eventType === 'lunch_end');
    const exit = [...sorted]
      .reverse()
      .find((e) => e.eventType === 'exit' || e.eventType === 'overtime_bonus');

    let lunchMs = 0;
    if (lunchStart && lunchEnd) {
      lunchMs = Math.max(
        0,
        new Date(lunchEnd.serverTimestamp).getTime() -
          new Date(lunchStart.serverTimestamp).getTime()
      );
    } else if (lunchStart && !lunchEnd && dateStr === todayStr) {
      lunchMs = Math.max(
        0,
        referenceDate.getTime() - new Date(lunchStart.serverTimestamp).getTime()
      );
    }

    const endMs = exit
      ? new Date(exit.serverTimestamp).getTime()
      : dateStr === todayStr
      ? referenceDate.getTime()
      : 0;

    if (endMs > 0) {
      const netHours = Math.max(
        0,
        (endMs - new Date(entry.serverTimestamp).getTime() - lunchMs) / 3600000
      );
      totalHours += netHours;
    }
  }

  return Number(totalHours.toFixed(2));
}

export function computeDailySummaries(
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
    const overtimeHours = Number(
      Math.max(0, totalHours - emp.dailyLimitHours).toFixed(2)
    );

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

// ============================================================
// Supabase-backed async persistence (falls back to in-memory)
// ============================================================

export async function loadChecadorStateAsync(): Promise<{
  employer: EmployerInfo;
  branches: Branch[];
  employees: Employee[];
  events: AttendanceEvent[];
  incidents: IncidentRecord[];
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = getChecadorDB();
    return {
      employer: db.employer,
      branches: db.branches,
      employees: db.employees,
      events: db.events,
      incidents: db.incidents,
    };
  }

  const [empRes, brRes, empsRes, evRes, incRes] = await Promise.all([
    sb.from('checador_employer').select('*').eq('id', 'default').maybeSingle(),
    sb.from('checador_branches').select('*'),
    sb.from('checador_employees').select('*').order('employee_code'),
    sb.from('checador_events').select('*').order('server_timestamp', { ascending: true }),
    sb.from('checador_incidents').select('*').order('created_at', { ascending: false }),
  ]);

  const employer: EmployerInfo = empRes.data
    ? {
        razonSocial: empRes.data.razon_social,
        rfc: empRes.data.rfc,
        registroPatronal: empRes.data.registro_patronal,
        domicilioFiscal: empRes.data.domicilio_fiscal,
      }
    : EMPLOYER_DEFAULT;

  const branches: Branch[] = (brRes.data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    address: b.address,
    openHours: b.open_hours,
    lat: b.lat,
    lng: b.lng,
    geofenceRadiusM: b.geofence_radius_m,
  }));

  const employees: Employee[] = (empsRes.data ?? []).map((e) => ({
    id: e.id,
    employeeCode: e.employee_code,
    curp: e.curp,
    name: e.name,
    role: e.role,
    branchId: e.branch_id,
    scheme: e.scheme,
    weeklyLimitHours: e.weekly_limit_hours,
    dailyLimitHours: e.daily_limit_hours,
    pin: e.pin ?? '1234',
    avatarUrl: e.avatar_url ?? undefined,
    boundDeviceId: e.bound_device_id ?? undefined,
    active: e.active,
  }));

  const events: AttendanceEvent[] = (evRes.data ?? []).map((ev) => ({
    id: ev.id,
    prevHash: ev.prev_hash,
    hash: ev.hash,
    employeeId: ev.employee_id,
    employeeCode: ev.employee_code,
    employeeName: ev.employee_name,
    employeeCurp: ev.employee_curp,
    employeeRole: ev.employee_role,
    branchId: ev.branch_id,
    branchName: ev.branch_name,
    eventType: ev.event_type,
    serverTimestamp: ev.server_timestamp,
    clientTimestamp: ev.client_timestamp,
    dateStr: ev.date_str,
    lat: ev.lat,
    lng: ev.lng,
    distanceMeters: ev.distance_meters,
    geofenceVerified: ev.geofence_verified,
    method: ev.method,
    deviceId: ev.device_id,
    notes: ev.notes ?? undefined,
  }));

  const incidents: IncidentRecord[] = (incRes.data ?? []).map((inc) => ({
    id: inc.id,
    employeeId: inc.employee_id,
    employeeName: inc.employee_name,
    employeeCurp: inc.employee_curp,
    branchId: inc.branch_id,
    dateStr: inc.date_str,
    type: inc.type,
    description: inc.description,
    status: inc.status,
    createdAt: inc.created_at,
    resolvedAt: inc.resolved_at ?? undefined,
    resolutionNote: inc.resolution_note ?? undefined,
  }));

  return {
    employer,
    branches: branches.length > 0 ? branches : BRANCHES_SEED,
    employees: employees.length > 0 ? employees : EMPLOYEES_SEED,
    events,
    incidents,
  };
}

export async function appendAttendanceEventAsync(input: AppendAttendanceInput): Promise<{
  ok: boolean;
  error?: string;
  event?: AttendanceEvent;
  distanceMeters?: number;
}> {
  const sb = getSupabaseClient();
  if (!sb) {
    return appendAttendanceEvent(input);
  }

  const state = await loadChecadorStateAsync();
  const normalizedCode = input.employeeCodeOrId.trim().toUpperCase();
  const employee = state.employees.find(
    (e) =>
      e.active &&
      (e.id.toUpperCase() === normalizedCode ||
        e.employeeCode.toUpperCase() === normalizedCode ||
        e.curp.toUpperCase() === normalizedCode)
  );

  if (!employee) {
    return { ok: false, error: 'Cédula, CURP o número de empleado no encontrado o inactivo.' };
  }

  if (input.eventType === 'overtime_bonus') {
    if (employee.scheme !== 'overtime_bonus') {
      return {
        ok: false,
        error: 'No estás asignado al esquema de Bono / Horas Extra en el panel administrativo.',
      };
    }
    const weeklyWorked = computeWeeklyWorkedHours(employee.id, state.events);
    if (weeklyWorked < employee.weeklyLimitHours) {
      return {
        ok: false,
        error: `El botón Bono / Horas Extra se activa al cumplir tus ${employee.weeklyLimitHours}h semanales (llevas ${weeklyWorked}h).`,
      };
    }
  }

  if (employee.boundDeviceId && employee.boundDeviceId !== input.deviceId) {
    return {
      ok: false,
      error:
        'Este trabajador ya tiene otro dispositivo vinculado. Pide al administrador desvincular el equipo si cambiaste de teléfono.',
    };
  }

  const otherSameDevice = state.employees.find(
    (e) => e.id !== employee.id && e.boundDeviceId === input.deviceId
  );
  if (otherSameDevice) {
    return {
      ok: false,
      error: `Este teléfono ya está vinculado a ${otherSameDevice.name} (${otherSameDevice.employeeCode}). No se permite checar por terceros.`,
    };
  }

  const branch =
    state.branches.find((b) => b.id === (input.branchId || employee.branchId)) ??
    state.branches.find((b) => b.id === employee.branchId) ??
    state.branches[0];

  const distanceMeters = haversineMeters(input.lat, input.lng, branch.lat, branch.lng);
  const geofenceVerified = distanceMeters <= branch.geofenceRadiusM;

  if (!geofenceVerified && !input.bypassGeofenceDemo) {
    return {
      ok: false,
      distanceMeters,
      error: `Estás a ${distanceMeters} m de ${branch.name} (máximo permitido: ${branch.geofenceRadiusM} m). Acércate a la sucursal para checar.`,
    };
  }

  if (!employee.boundDeviceId) {
    await sb
      .from('checador_employees')
      .update({ bound_device_id: input.deviceId })
      .eq('id', employee.id);
  }

  const serverTimestamp =
    input.method === 'offline_sync' && input.clientTimestamp
      ? input.clientTimestamp
      : new Date().toISOString();
  const dateStr = serverTimestamp.slice(0, 10);
  const prevHash =
    state.events.length > 0
      ? state.events[state.events.length - 1].hash
      : 'GENESIS_DOF_16122026';

  const hash = computeEventHash(
    prevHash,
    employee.curp,
    input.eventType,
    serverTimestamp,
    input.lat,
    input.lng
  );

  const created: AttendanceEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    prevHash,
    hash,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    employeeCurp: employee.curp,
    employeeRole: employee.role,
    branchId: branch.id,
    branchName: branch.name,
    eventType: input.eventType,
    serverTimestamp,
    clientTimestamp: input.clientTimestamp || serverTimestamp,
    dateStr,
    lat: input.lat,
    lng: input.lng,
    distanceMeters,
    geofenceVerified,
    method: input.method,
    deviceId: input.deviceId,
    notes: input.notes,
  };

  const { error } = await sb.from('checador_events').insert({
    id: created.id,
    prev_hash: created.prevHash,
    hash: created.hash,
    employee_id: created.employeeId,
    employee_code: created.employeeCode,
    employee_name: created.employeeName,
    employee_curp: created.employeeCurp,
    employee_role: created.employeeRole,
    branch_id: created.branchId,
    branch_name: created.branchName,
    event_type: created.eventType,
    server_timestamp: created.serverTimestamp,
    client_timestamp: created.clientTimestamp,
    date_str: created.dateStr,
    lat: created.lat,
    lng: created.lng,
    distance_meters: created.distanceMeters,
    geofence_verified: created.geofenceVerified,
    method: created.method,
    device_id: created.deviceId,
    notes: created.notes ?? null,
  });

  if (error) {
    return { ok: false, error: `Error al guardar en Supabase: ${error.message}` };
  }

  return { ok: true, event: created, distanceMeters };
}
