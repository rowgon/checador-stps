import { NextResponse } from 'next/server';
import { loadChecadorStateAsync } from '@/lib/stpsDb';

const ADMIN_ACCOUNTS: Array<{ email: string; password: string; name: string }> = [
  {
    email: 'admin@barbershop.mx',
    password: process.env.ADMIN_PASSWORD || 'Admin2026!',
    name: 'Administrador General',
  },
  {
    email: 'sergio@barbershop.mx',
    password: process.env.SERGIO_PASSWORD || 'Sergio2026!',
    name: 'Sergio Fernández',
  },
];

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      role: 'admin' | 'worker';
      username?: string;
      password?: string;
    };

    if (body.role === 'admin') {
      const email = (body.username || '').trim().toLowerCase();
      const pass = body.password || '';
      const found = ADMIN_ACCOUNTS.find(
        (a) => a.email.toLowerCase() === email && a.password === pass
      );
      if (!found) {
        return NextResponse.json(
          { error: 'Usuario o contraseña de administrador incorrectos.' },
          { status: 401 }
        );
      }
      return NextResponse.json({ ok: true, role: 'admin', name: found.name, email: found.email });
    }

    const code = (body.username || '').trim().toUpperCase();
    const pin = (body.password || '').trim();
    const state = await loadChecadorStateAsync();
    const emp = state.employees.find(
      (e) =>
        e.active &&
        (e.employeeCode.toUpperCase() === code || e.curp.toUpperCase() === code)
    );

    if (!emp || (emp.pin ?? '1234') !== pin) {
      return NextResponse.json(
        { error: 'Cédula/CURP o PIN incorrecto.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      role: 'worker',
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      name: emp.name,
    });
  } catch {
    return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  }
}
