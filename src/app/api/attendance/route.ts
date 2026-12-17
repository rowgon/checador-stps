import { NextResponse } from 'next/server';
import { appendAttendanceEventAsync, type AppendAttendanceInput } from '@/lib/stpsDb';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AppendAttendanceInput;
    if (!body.employeeCodeOrId || !body.eventType || !body.deviceId) {
      return NextResponse.json(
        { error: 'Faltan datos obligatorios (cédula/ID, tipo de evento o dispositivo).' },
        { status: 400 }
      );
    }

    const result = await appendAttendanceEventAsync({
      employeeCodeOrId: body.employeeCodeOrId,
      branchId: body.branchId,
      eventType: body.eventType,
      lat: Number(body.lat),
      lng: Number(body.lng),
      method: body.method ?? 'app',
      deviceId: body.deviceId,
      clientTimestamp: body.clientTimestamp,
      notes: body.notes,
      bypassGeofenceDemo: Boolean(body.bypassGeofenceDemo),
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, distanceMeters: result.distanceMeters },
        { status: 403 }
      );
    }

    return NextResponse.json(result.event, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  }
}
