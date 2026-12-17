export type WorkScheme = 'reduced' | 'overtime_bonus';

export type AttendanceEventType =
  | 'entry'
  | 'lunch_start'
  | 'lunch_end'
  | 'exit'
  | 'overtime_start'
  | 'overtime_bonus';

export type PunchMethod = 'app' | 'qr' | 'offline_sync' | 'auto_cap';

export type IncidentType =
  | 'omision_marcaje'
  | 'vacaciones'
  | 'incapacidad'
  | 'comision'
  | 'falla_tecnica'
  | 'aclaracion_15d';

export interface EmployerInfo {
  razonSocial: string;
  rfc: string;
  registroPatronal: string;
  domicilioFiscal: string;
}

export interface Branch {
  id: string;
  name: string;
  address: string;
  openHours: string;
  lat: number;
  lng: number;
  geofenceRadiusM: number;
}

export interface Employee {
  id: string;
  employeeCode: string;
  curp: string;
  name: string;
  role: string;
  branchId: string;
  scheme: WorkScheme;
  weeklyLimitHours: number;
  dailyLimitHours: number;
  pin?: string;
  avatarUrl?: string;
  boundDeviceId?: string;
  active: boolean;
}

export interface AttendanceEvent {
  id: string;
  prevHash: string;
  hash: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeCurp: string;
  employeeRole: string;
  branchId: string;
  branchName: string;
  eventType: AttendanceEventType;
  serverTimestamp: string;
  clientTimestamp: string;
  dateStr: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  geofenceVerified: boolean;
  method: PunchMethod;
  deviceId: string;
  notes?: string;
}

export interface IncidentRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCurp: string;
  branchId: string;
  dateStr: string;
  type: IncidentType;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  resolvedAt?: string;
  resolutionNote?: string;
}

export interface DailySummaryRow {
  dateStr: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  employeeCurp: string;
  branchName: string;
  scheme: WorkScheme;
  entryTime: string | null;
  lunchMinutes: number;
  exitTime: string | null;
  ordinaryHours: number;
  overtimeHours: number;
  status: 'completo' | 'en_turno' | 'comida' | 'omision' | 'descanso';
}
