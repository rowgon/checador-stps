'use client';

import React from 'react';
import type { DayHoursPoint } from '@/lib/hoursHelpers';

export function WorkerWeeklyChart({
  series,
  weeklyLimitHours,
}: {
  series: DayHoursPoint[];
  weeklyLimitHours: number;
}) {
  const totalOrd = Number(series.reduce((s, d) => s + d.ordinaryHours, 0).toFixed(1));
  const totalExtra = Number(series.reduce((s, d) => s + d.overtimeHours, 0).toFixed(1));
  const pct = Math.min(100, Math.round((totalOrd / Math.max(1, weeklyLimitHours)) * 100));
  const maxDay = Math.max(8, ...series.map((d) => d.ordinaryHours + d.overtimeHours));

  return (
    <section className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
          Mi Resumen Semanal de Horas
        </h2>
        <span className="text-xs font-mono font-bold text-slate-950">
          {totalOrd}h ord. + {totalExtra}h bono
        </span>
      </div>

      {/* Progress Bar toward Weekly Cap */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] font-semibold text-slate-800">
          <span>Progreso jornada ordinaria ({pct}%)</span>
          <span>Meta: {weeklyLimitHours}h</span>
        </div>
        <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden flex">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Mon-Sun Stacked Bar Chart */}
      <div className="pt-2">
        <div className="grid grid-cols-7 gap-2 items-end h-28">
          {series.map((d) => {
            const ordH = Math.round((d.ordinaryHours / maxDay) * 80);
            const extH = Math.round((d.overtimeHours / maxDay) * 80);
            const totalDay = Number((d.ordinaryHours + d.overtimeHours).toFixed(1));
            return (
              <div key={d.dateStr} className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-mono font-bold text-slate-800">
                  {totalDay > 0 ? `${totalDay}h` : '—'}
                </span>
                <div className="w-full max-w-[26px] h-20 bg-slate-100 rounded-md flex flex-col justify-end overflow-hidden border border-slate-200">
                  {extH > 0 && (
                    <div
                      className="w-full bg-blue-600"
                      style={{ height: `${extH}px` }}
                      title={`Extra/Bono: ${d.overtimeHours}h`}
                    />
                  )}
                  {ordH > 0 && (
                    <div
                      className="w-full bg-emerald-600"
                      style={{ height: `${ordH}px` }}
                      title={`Ordinarias: ${d.ordinaryHours}h`}
                    />
                  )}
                </div>
                <span className="text-[10px] font-bold text-slate-800">{d.dayLabel}</span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-4 pt-2 border-t border-slate-200 mt-2 text-[11px] font-semibold text-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
            Ordinarias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
            Bono / Horas Extra
          </span>
        </div>
      </div>
    </section>
  );
}

export interface AdminEmployeeChartRow {
  code: string;
  name: string;
  ordinaryHours: number;
  overtimeHours: number;
  weeklyLimitHours: number;
}

export function AdminHoursDashboard({
  employeeRows,
  weekSeries,
}: {
  employeeRows: AdminEmployeeChartRow[];
  weekSeries: DayHoursPoint[];
}) {
  const maxEmpTotal = Math.max(
    46,
    ...employeeRows.map((r) => r.ordinaryHours + r.overtimeHours)
  );
  const maxDayTotal = Math.max(
    8,
    ...weekSeries.map((d) => d.ordinaryHours + d.overtimeHours)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Chart 1: Ordinary vs Overtime/Bonus by Employee (Weekly) */}
      <div className="bg-white rounded-2xl border border-slate-300 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Horas Ordinarias vs. Bono / Extra por Trabajador (Semana)
            </h3>
            <p className="text-[11px] font-medium text-slate-700">
              Comparativo semanal acumulado frente al tope autorizado
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-bold text-slate-800 shrink-0">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> Ord.
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Bono
            </span>
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          {employeeRows.map((row) => {
            const ordPct = Math.min(100, (row.ordinaryHours / maxEmpTotal) * 100);
            const extPct = Math.min(100 - ordPct, (row.overtimeHours / maxEmpTotal) * 100);
            return (
              <div key={row.code} className="space-y-1">
                <div className="flex justify-between text-xs font-semibold text-slate-900">
                  <span>
                    <span className="font-mono font-bold">{row.code}</span> · {row.name}
                  </span>
                  <span className="font-mono text-[11px]">
                    <span className="text-emerald-800 font-bold">{row.ordinaryHours}h</span>
                    {' + '}
                    <span className="text-blue-800 font-bold">{row.overtimeHours}h</span>
                    <span className="text-slate-700"> / {row.weeklyLimitHours}h</span>
                  </span>
                </div>
                <div className="h-3.5 w-full rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${ordPct}%` }}
                  />
                  <div
                    className="h-full bg-blue-600"
                    style={{ width: `${extPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chart 2: Daily Team Hours (Mon-Sun) */}
      <div className="bg-white rounded-2xl border border-slate-300 p-4 space-y-3 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Distribución Diaria del Equipo (Lun – Dom)
            </h3>
            <p className="text-[11px] font-medium text-slate-700">
              Total de horas ordinarias y extras registradas por día
            </p>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-36 pt-2">
          {weekSeries.map((d) => {
            const ordH = Math.round((d.ordinaryHours / maxDayTotal) * 96);
            const extH = Math.round((d.overtimeHours / maxDayTotal) * 96);
            const totalDay = Number((d.ordinaryHours + d.overtimeHours).toFixed(1));
            return (
              <div key={d.dateStr} className="flex flex-col items-center gap-1">
                <span className="text-[10px] font-mono font-bold text-slate-900">
                  {totalDay > 0 ? `${totalDay}h` : '0h'}
                </span>
                <div className="w-full max-w-[34px] h-24 bg-slate-100 rounded-lg flex flex-col justify-end overflow-hidden border border-slate-200">
                  {extH > 0 && (
                    <div
                      className="w-full bg-blue-600"
                      style={{ height: `${extH}px` }}
                    />
                  )}
                  {ordH > 0 && (
                    <div
                      className="w-full bg-emerald-600"
                      style={{ height: `${ordH}px` }}
                    />
                  )}
                </div>
                <span className="text-[11px] font-bold text-slate-900">{d.dayLabel}</span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px] font-semibold text-slate-800">
          <span>
            Total semana Ord:{' '}
            <strong className="text-emerald-800">
              {weekSeries.reduce((s, d) => s + d.ordinaryHours, 0).toFixed(1)}h
            </strong>
          </span>
          <span>
            Total semana Bono/Extra:{' '}
            <strong className="text-blue-800">
              {weekSeries.reduce((s, d) => s + d.overtimeHours, 0).toFixed(1)}h
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
}
