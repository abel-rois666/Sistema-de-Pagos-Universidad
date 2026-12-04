import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, TrendingUp, AlertCircle, Inbox, BarChart2, Banknote, CreditCard, ListChecks } from 'lucide-react';
import type { PaymentPlan, Alumno, CicloEscolar } from '../types';
import { supabase, fetchAllSupabase } from '../lib/supabase';
import { useAppStore } from '../store/useAppStore';
import { useCicloModulo } from '../hooks/useCicloModulo';
import { extractMonth, isPaid, getRestanteFromEstatus , toTitleCase} from '../utils';
import LoadingSkeleton from './LoadingSkeleton';
import SelectorCicloModulo from './ui/SelectorCicloModulo';
import EstadoError from './ui/EstadoError';

interface EstadisticasProps {
  onBack: () => void;
}

interface LibreRow {
  concepto: string;
  cantidad: number;
  costo_unitario: number;
  subtotal: number;
  fecha_recibo: string;
  alumno_id?: string;
  recibo_id?: string;
  recibo_total?: number;
  uso_saldo_a_favor?: number;
}

const CACHE_LIBRES_TTL_MS = 60_000;
const cacheLibresPorCiclo = new Map<string, { filas: LibreRow[]; ts: number }>();

export default function Estadisticas({ onBack }: EstadisticasProps) {
  const { plans, alumnos, ciclos, activeCicloId: cicloGlobalId, currentUser } = useAppStore();
  const [activeCicloId, setCicloModuloId] = useCicloModulo('estadisticas', ciclos, cicloGlobalId, currentUser?.id);
  const activeCiclo = ciclos.find(c => c.id === activeCicloId);
  const [activeTab, setActiveTab] = useState<'planes' | 'libres'>('planes');
  
  // -- Filtros --
  const [filtroAnioTit, setFiltroAnioTit] = useState<string>(new Date().getFullYear().toString());

  const [libres, setLibres] = useState<LibreRow[]>([]);
  const [loadingLibres, setLoadingLibres] = useState(false);
  const [errorLibres, setErrorLibres] = useState('');
  const [reintentoLibres, setReintentoLibres] = useState(0);

  // ── Fetch pagos libres from DB (con caché breve por ciclo para evitar re-lecturas al cambiar de vista) ──
  useEffect(() => {
    let vigente = true;
    const consulta = new AbortController();
    setErrorLibres('');
    if (!activeCiclo?.id) { setLibres([]); setLoadingLibres(false); return; }

    const cacheado = reintentoLibres === 0 ? cacheLibresPorCiclo.get(activeCiclo.id) : undefined;
    if (cacheado && Date.now() - cacheado.ts < CACHE_LIBRES_TTL_MS) {
      setLibres(cacheado.filas);
      setLoadingLibres(false);
      return;
    }

    setLoadingLibres(true);
    setLibres([]);

    fetchAllSupabase(() => supabase
      .from('recibos_detalles')
      .select('concepto, cantidad, costo_unitario, subtotal, recibos!inner(id, fecha_recibo, total, alumno_id, uso_saldo_a_favor)')
      .is('indice_concepto_plan', null)
      .eq('recibos.ciclo_id', activeCiclo.id)
      .neq('recibos.estatus', 'CANCELADO').order('id').abortSignal(consulta.signal))
      .then(({ data, error }) => {
        if (!vigente) return;
        if (error) throw error;
        if (data) {
          const filas: LibreRow[] = data.map((d: any) => ({
            concepto: d.concepto,
            cantidad: d.cantidad,
            costo_unitario: d.costo_unitario,
            subtotal: d.subtotal,
            fecha_recibo: d.recibos?.fecha_recibo || '',
            alumno_id: d.recibos?.alumno_id,
            recibo_id: d.recibos?.id,
            recibo_total: Math.max(Number(d.recibos?.total) || 1, 0.01),
            uso_saldo_a_favor: d.recibos?.uso_saldo_a_favor || 0,
          }));
          cacheLibresPorCiclo.set(activeCiclo.id, { filas, ts: Date.now() });
          setLibres(filas);
        }
        setLoadingLibres(false);
      }).catch(() => {
        if (vigente) { setErrorLibres('Los pagos libres no están disponibles. No interpretes esta consulta como ausencia de pagos.'); setLoadingLibres(false); }
      });
    return () => { vigente = false; consulta.abort(); };
  }, [activeCiclo?.id, reintentoLibres]);

  // ── Plan stats (existing logic) ────────────────────────────────────────────
  const stats = useMemo(() => {
    let totalPaid = 0;
    let totalOwed = 0;
    let totalTitPaid = 0;
    let totalTitOwed = 0;
    
    const monthsData: Record<string, { paid: number; owed: number }> = {};
    const titMonthsData: Record<string, { paid: number; owed: number }> = {};
    const licenciaturaData: Record<string, { paid: number; owed: number }> = {};
    const turnoData: Record<string, { paid: number; owed: number }> = {};

    const processPayment = (plan: PaymentPlan, cantidad: number, estatus: string, fecha: string, isBaja: boolean) => {
      if (!cantidad) return;
      const month = extractMonth(fecha);
      const isTit = plan.tipo_plan === 'Titulación';
      if (isTit && !titMonthsData[month]) titMonthsData[month] = { paid: 0, owed: 0 };
      if (!isTit && !monthsData[month]) monthsData[month] = { paid: 0, owed: 0 };
      
      const lic = plan.licenciatura?.trim() || 'Desconocida';
      if (!isTit && !licenciaturaData[lic]) licenciaturaData[lic] = { paid: 0, owed: 0 };
      
      let fallbackTurno = '';
      if (plan.grado_turno && plan.grado_turno.includes('/')) fallbackTurno = plan.grado_turno.split('/')[1].trim();
      const tur = plan.turno?.trim() || fallbackTurno || 'Desconocido';
      if (!isTit && !turnoData[tur]) turnoData[tur] = { paid: 0, owed: 0 };

      if (isPaid(estatus)) {
        if (isTit) {
          totalTitPaid += Number(cantidad);
          titMonthsData[month].paid += Number(cantidad);
        } else {
          totalPaid += Number(cantidad);
          monthsData[month].paid += Number(cantidad);
          licenciaturaData[lic].paid += Number(cantidad);
          turnoData[tur].paid += Number(cantidad);
        }
      } else {
        if (!isBaja) {
          const restante = getRestanteFromEstatus(estatus, Number(cantidad));
          const abonado = Number(cantidad) - restante;
          if (abonado > 0) {
            if (isTit) {
              totalTitPaid += abonado;
              titMonthsData[month].paid += abonado;
            } else {
              totalPaid += abonado;
              monthsData[month].paid += abonado;
              licenciaturaData[lic].paid += abonado;
              turnoData[tur].paid += abonado;
            }
          }
          if (isTit) {
            totalTitOwed += restante;
            titMonthsData[month].owed += restante;
          } else {
            totalOwed += restante;
            monthsData[month].owed += restante;
            licenciaturaData[lic].owed += restante;
            turnoData[tur].owed += restante;
          }
        }
      }
    };

    plans.forEach(plan => {
      const isTit = plan.tipo_plan === 'Titulación';
      
      // Filtro para planes Ordinarios (no titulación)
      if (!isTit) {
        if (activeCiclo && plan.ciclo_id !== activeCiclo.id
          && (plan.ciclo_id || plan.ciclo_escolar !== activeCiclo.nombre)) {
           return;
        }
      }

      const alumno = alumnos.find(a => a.id === plan.alumno_id || a.nombre_completo === plan.nombre_alumno);
      const isBaja = alumno?.estatus === 'BAJA';
      for (let i = 1; i <= 18; i++) {
        const cantidad = plan[`cantidad_${i}` as keyof PaymentPlan] as number | undefined;
        const estatus = plan[`estatus_${i}` as keyof PaymentPlan] as string | undefined;
        const fecha = plan[`fecha_${i}` as keyof PaymentPlan] as string | undefined;
        if (cantidad && fecha) {
           if (isTit) {
               const anioPago = extractMonth(fecha).split(' ')[1] || '';
               if (filtroAnioTit !== 'todo' && anioPago !== filtroAnioTit) continue;
           }
           processPayment(plan, cantidad, estatus || '', fecha, isBaja);
        }
      }
    });

    const monthOrder = ['AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'OTROS', 'DESCONOCIDO'];
    const getSortValue = (mon: string) => {
      const parts = mon.split(' ');
      const monthName = parts[0];
      const year = parts.length > 1 ? parseInt(parts[1], 10) : 0;
      let mIndex = monthOrder.indexOf(monthName);
      if (mIndex === -1) mIndex = 99;
      return (year * 100) + mIndex;
    };

    const sortedMonths = Object.entries(monthsData).sort((a, b) => getSortValue(a[0]) - getSortValue(b[0]));
    const sortedTitMonths = Object.entries(titMonthsData).sort((a, b) => getSortValue(a[0]) - getSortValue(b[0]));
    const sortedLicenciaturas = Object.entries(licenciaturaData).sort((a, b) => b[1].paid + b[1].owed - (a[1].paid + a[1].owed));
    const sortedTurnos = Object.entries(turnoData).sort((a, b) => b[1].paid + b[1].owed - (a[1].paid + a[1].owed));
    return { totalPaid, totalOwed, totalTitPaid, totalTitOwed, sortedMonths, sortedTitMonths, sortedLicenciaturas, sortedTurnos };
  }, [plans, alumnos, activeCiclo?.nombre, activeCiclo?.id, filtroAnioTit, ciclos]);

  // ── Pagos libres stats ─────────────────────────────────────────────────────
  const libresStats = useMemo(() => {
    let totalLibres = 0;
    let totalMonederoLibres = 0;

    // By concept
    const byConcepto: Record<string, { monto: number; count: number }> = {};
    libres.forEach(r => {
      totalLibres += Number(r.subtotal);
      
      // Prorrateo exacto: Si el ticket costó $1000 y se usaron $500 de monedero (50%).
      // Y un detalle específico libre (ej. Examen) costó $200. (200 / 1000) * 500 = $100.
      if (r.uso_saldo_a_favor && r.uso_saldo_a_favor > 0 && r.recibo_total) {
        const proporcion = Number(r.subtotal) / Number(r.recibo_total);
        totalMonederoLibres += (Number(r.uso_saldo_a_favor) * proporcion);
      }

      if (!byConcepto[r.concepto]) byConcepto[r.concepto] = { monto: 0, count: 0 };
      byConcepto[r.concepto].monto += Number(r.subtotal);
      byConcepto[r.concepto].count += 1;
    });
    const sortedConceptos = Object.entries(byConcepto).sort((a, b) => b[1].monto - a[1].monto);
    // By month
    const byMes: Record<string, number> = {};
    libres.forEach(r => {
      const m = extractMonth(r.fecha_recibo);
      byMes[m] = (byMes[m] || 0) + Number(r.subtotal);
    });
    const monthOrder = ['AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'OTROS', 'DESCONOCIDO'];
    const getSortValueLibres = (mon: string) => {
      const parts = mon.split(' ');
      const monthName = parts[0];
      const year = parts.length > 1 ? parseInt(parts[1], 10) : 0;
      let mIndex = monthOrder.indexOf(monthName);
      if (mIndex === -1) mIndex = 99;
      return (year * 100) + mIndex;
    };
    const sortedMeses = Object.entries(byMes).sort((a, b) => getSortValueLibres(a[0]) - getSortValueLibres(b[0]));
    // Unique students
    const uniqueAlumnos = new Set(libres.map(r => r.alumno_id).filter(Boolean)).size;
    return { totalLibres, totalMonederoLibres, sortedConceptos, sortedMeses, uniqueAlumnos };
  }, [libres]);

  const totalGeneral = stats.totalPaid + stats.totalTitPaid + libresStats.totalLibres;

  return (
    <div className="w-full min-w-0 text-[var(--ui-texto)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-8">
        {/* Back button */}
        <div className="flex items-center justify-between mb-6">
          <button onClick={onBack} className="flex items-center gap-2 text-[#45515e] hover:text-[#222222] dark:text-gray-300 dark:hover:text-white font-medium transition-colors" style={{ fontFamily: 'var(--font-ui)' }}>
            <ArrowLeft size={20} /> Volver al inicio
          </button>
        </div>

        <div className="mb-6">
          <h1 className="ui-titulo mb-1">Estadísticas generales</h1>
          <p className="ui-texto-secundario leading-[1.50]">Resumen financiero · {activeCiclo?.nombre || 'Ciclo sin seleccionar'} · {activeCiclo?.tipo_periodo || ''}</p>
          <SelectorCicloModulo ciclos={ciclos} cicloId={activeCicloId || ''}
            label="Ciclo de estadísticas" onChange={setCicloModuloId} className="mt-3 w-full max-w-xs" />
        </div>

        {errorLibres && <div className="mb-4"><EstadoError mensaje={errorLibres} onReintentar={() => setReintentoLibres(n => n + 1)} /></div>}
        {/* ── KPI CARDS ─────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
          {/* Ingresos Lic/Esp */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <ListChecks size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Ingresos de planes (licenciatura y especialidad)</p>
            <p className="text-xl font-semibold tabular-nums break-words text-emerald-700 dark:text-emerald-400 leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>${stats.totalPaid.toLocaleString()}</p>
            <p className="text-xs ui-texto-secundario mt-1">cobrado de planes</p>
          </motion.div>

          {/* Adeudo Lic/Esp */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <AlertCircle size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Adeudo de planes (licenciatura y especialidad)</p>
            <p className="text-xl font-semibold tabular-nums break-words text-rose-700 dark:text-rose-400 leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>${stats.totalOwed.toLocaleString()}</p>
            {(stats.totalPaid + stats.totalOwed) > 0 && (
              <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden shadow-inner">
                <div className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full transition-all duration-700 shadow-[0_0_8px_rgba(52,211,153,0.5)]"
                  style={{ width: `${(stats.totalPaid / (stats.totalPaid + stats.totalOwed)) * 100}%` }} />
              </div>
            )}
            <p className="text-xs ui-texto-secundario mt-1">pendiente de cobro</p>
          </motion.div>
          
          {/* Ingresos de titulación */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <Banknote size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Ingresos de titulación</p>
            <p className="text-xl font-semibold tabular-nums break-words text-teal-700 dark:text-teal-400 leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>${stats.totalTitPaid.toLocaleString()}</p>
            <p className="text-xs ui-texto-secundario mt-1">cobrado en titulación</p>
          </motion.div>

          {/* Adeudo de titulación */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.15 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <AlertCircle size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Adeudo de titulación</p>
            <p className="text-xl font-semibold tabular-nums break-words text-orange-700 dark:text-orange-400 leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>${stats.totalTitOwed.toLocaleString()}</p>
            {(stats.totalTitPaid + stats.totalTitOwed) > 0 && (
              <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden shadow-inner">
                <div className="h-full bg-gradient-to-r from-teal-400 to-green-500 rounded-full transition-all duration-700 shadow-[0_0_8px_rgba(20,184,166,0.5)]"
                  style={{ width: `${(stats.totalTitPaid / (stats.totalTitPaid + stats.totalTitOwed)) * 100}%` }} />
              </div>
            )}
            <p className="text-xs ui-texto-secundario mt-1">pendiente en titulación</p>
          </motion.div>

          {/* Pagos libres */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.2 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <CreditCard size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Pagos libres</p>
            <p className="text-xl font-semibold tabular-nums break-words text-sky-700 dark:text-sky-400 leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>{loadingLibres ? 'Consultando…' : errorLibres ? 'No disponible' : `$${libresStats.totalLibres.toLocaleString()}`}</p>
            <p className="text-xs ui-texto-secundario mt-1">cobros sin plan</p>
          </motion.div>

          {/* Total Caja */}
          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.25 }}
            className="min-w-0 flex flex-col rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4"

          >

            <div className="ui-estado-info mb-3 grid size-9 place-items-center rounded-lg">
              <TrendingUp size={18} />
            </div>
            <p className="text-sm font-semibold ui-texto-secundario">Total de caja general</p>
            <p className="text-xl font-semibold tabular-nums break-words text-[var(--ui-enlace)] leading-tight mt-0.5" style={{ fontFamily: 'var(--font-data)' }}>{loadingLibres ? 'Consultando…' : errorLibres ? 'Incompleto' : `$${totalGeneral.toLocaleString()}`}</p>
            <p className="text-xs ui-texto-secundario mt-1">{errorLibres ? 'falta consultar pagos libres' : 'ingresos consolidados'}</p>
          </motion.div>
        </div>

        {/* ── TABS ─────────────────────────────────────────────────────────── */}
        <div className="flex max-w-full flex-wrap gap-2 mb-6 p-1 bg-[#f0f0f0] dark:bg-[rgba(255,255,255,0.06)] rounded-[9999px] w-fit">
          <button
            type="button" aria-pressed={activeTab === 'planes'} onClick={() => setActiveTab('planes')}
            className={`flex items-center gap-2 px-5 py-2 rounded-[9999px] font-medium text-[14px] transition-all ${activeTab === 'planes' ? 'bg-white dark:bg-[#1c2228] text-[#1456f0] dark:text-[#60a5fa] shadow-[var(--shadow-subtle)]' : 'text-[#45515e] dark:text-gray-400 hover:text-[#222222] dark:hover:text-gray-200 hover:bg-white/50 dark:hover:bg-[rgba(255,255,255,0.08)]'}`}
          >
            <BarChart2 size={16} /> Planes de pago
          </button>
          <button
            type="button" aria-pressed={activeTab === 'libres'} onClick={() => setActiveTab('libres')}
            className={`flex items-center gap-2 px-5 py-2 rounded-[9999px] font-medium text-[14px] transition-all ${activeTab === 'libres' ? 'bg-white dark:bg-[#1c2228] text-[#1456f0] dark:text-[#60a5fa] shadow-[var(--shadow-subtle)]' : 'text-[#45515e] dark:text-gray-400 hover:text-[#222222] dark:hover:text-gray-200 hover:bg-white/50 dark:hover:bg-[rgba(255,255,255,0.08)]'}`}
          >
            <CreditCard size={16} /> Pagos libres
            {libresStats.totalLibres > 0 && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeTab === 'libres' ? 'bg-[#1456f0] text-white' : 'bg-[#bfdbfe] text-[#1456f0]'}`}>
                {libres.length}
              </span>
            )}
          </button>
        </div>

        {/* ── TAB: PLANES ──────────────────────────────────────────────────── */}
        {activeTab === 'planes' && (
          <div className="space-y-6">
            {/* Monthly Breakdown */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
              className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden">
              <div className="p-6 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)]">
                <h2 className="ui-seccion">Desglose mensual ordinario</h2>
              </div>
              <div className="p-6">
                {stats.sortedMonths.length > 0 ? (
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full text-left border-collapse" style={{ fontFamily: 'var(--font-data)' }}>
                      <thead>
                        <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                          <th scope="col" className="py-3 px-4 font-semibold rounded-tl-lg">Mes o periodo</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right">Ingresos</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right">Adeudo pendiente</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right rounded-tr-lg">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.sortedMonths.map(([month, data], idx) => (
                          <motion.tr
                            initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.2 + idx * 0.05, duration: 0.2 }}
                            key={month} className="border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)] hover:bg-[rgba(0,0,0,0.02)] dark:hover:bg-[rgba(255,255,255,0.03)]">
                            <td className="py-4 px-4 font-medium text-[#222222] dark:text-gray-200">{toTitleCase(month)}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">${data.paid.toLocaleString()}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-red-600 dark:text-red-400">${data.owed.toLocaleString()}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-[#222222] dark:text-gray-100">${(data.paid + data.owed).toLocaleString()}</td>
                          </motion.tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#f2f3f5] dark:bg-[#1c2228] font-semibold text-[#222222] dark:text-gray-100">
                          <td className="py-4 px-4 rounded-bl-lg">Total</td>
                          <td className="py-4 px-4 text-right text-green-700 dark:text-green-400">${stats.totalPaid.toLocaleString()}</td>
                          <td className="py-4 px-4 text-right text-red-700 dark:text-red-400">${stats.totalOwed.toLocaleString()}</td>
                          <td className="py-4 px-4 text-right text-[#222222] dark:text-white rounded-br-lg">${(stats.totalPaid + stats.totalOwed).toLocaleString()}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-16 flex flex-col items-center">
                    <div className="bg-[#bfdbfe] dark:bg-[#1d4ed8]/30 text-[#1456f0] dark:text-[#60a5fa] w-20 h-20 rounded-[20px] flex items-center justify-center mb-4"><Inbox size={40} /></div>
                    <h3 className="text-xl font-semibold tabular-nums break-words text-[#222222] dark:text-gray-200 mb-2" style={{ fontFamily: 'var(--font-display)' }}>No hay datos financieros</h3>
                    <p className="ui-texto-secundario">No se encontraron registros para este ciclo.</p>
                  </div>
                )}
              </div>
            </motion.div>

            {/* Titulación rendering logic was here */}

            {/* By Licenciatura + Turno */}
            {stats.sortedLicenciaturas.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden">
                  <div className="p-5 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)]">
                    <h2 className="ui-seccion">Por licenciatura</h2>
                  </div>
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                          <th scope="col" className="py-3 px-4 font-semibold">Licenciatura</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right text-emerald-700 dark:text-emerald-300">Pagado</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right text-rose-700 dark:text-rose-300">Adeudo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.sortedLicenciaturas.map(([lic, data]) => (
                          <tr key={lic} className="border-b border-gray-50 dark:border-gray-700 hover:bg-[var(--ui-suave)]">
                            <td className="py-3 px-4 font-medium text-gray-700 dark:text-gray-300 truncate max-w-[150px]" title={toTitleCase(lic)}>{toTitleCase(lic)}</td>
                            <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">${data.paid.toLocaleString()}</td>
                            <td className="py-3 px-4 text-right tabular-nums font-semibold text-rose-700 dark:text-rose-300">${data.owed.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden">
                  <div className="p-5 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)]">
                    <h2 className="ui-seccion">Por turno</h2>
                  </div>
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                          <th scope="col" className="py-3 px-4 font-semibold">Turno</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right text-emerald-700 dark:text-emerald-300">Pagado</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right text-rose-700 dark:text-rose-300">Adeudo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.sortedTurnos.map(([tur, data]) => (
                          <tr key={tur} className="border-b border-gray-50 dark:border-gray-700 hover:bg-[var(--ui-suave)]">
                            <td className="py-3 px-4 font-medium text-gray-700 dark:text-gray-300">{tur}</td>
                            <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">${data.paid.toLocaleString()}</td>
                            <td className="py-3 px-4 text-right tabular-nums font-semibold text-rose-700 dark:text-rose-300">${data.owed.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
            {/* Monthly Breakdown Titulación */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.15 }}
              className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden mt-6">
              <div className="p-6 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)] flex items-center justify-between gap-4 flex-wrap">
                <h2 className="ui-seccion">Desglose mensual de titulación</h2>
                <select 
                     value={filtroAnioTit} 
                     onChange={(e) => setFiltroAnioTit(e.target.value)}
                     aria-label="Año del desglose de titulación" className="ui-campo max-w-full"
                >
                     <option value="todo">Todos los años</option>
                     {Array.from({ length: 15 }, (_, i) => new Date().getFullYear() + 6 - i).map(y => (
                         <option key={y} value={y.toString()}>Año {y}</option>
                     ))}
                </select>
              </div>
              <div className="p-6">
                {stats.sortedTitMonths.length > 0 ? (
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full text-left border-collapse" style={{ fontFamily: 'var(--font-data)' }}>
                      <thead>
                        <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                          <th scope="col" className="py-3 px-4 font-semibold rounded-tl-lg">Mes o periodo</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right">Ingresos</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right">Adeudo pendiente</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right rounded-tr-lg">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.sortedTitMonths.map(([month, data], idx) => (
                          <motion.tr
                            initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.2 + idx * 0.05, duration: 0.2 }}
                            key={month} className="border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)] hover:bg-[rgba(0,0,0,0.02)] dark:hover:bg-[rgba(255,255,255,0.03)]">
                            <td className="py-4 px-4 font-medium text-[#222222] dark:text-gray-200">{toTitleCase(month)}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-teal-800 dark:text-teal-300">${data.paid.toLocaleString()}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-amber-800 dark:text-amber-300">${data.owed.toLocaleString()}</td>
                            <td className="py-4 px-4 text-right tabular-nums font-semibold text-[#222222] dark:text-gray-100">${(data.paid + data.owed).toLocaleString()}</td>
                          </motion.tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#f2f3f5] dark:bg-[#1c2228] font-semibold text-teal-900 dark:text-teal-100">
                          <td className="py-4 px-4 rounded-bl-lg">Total de titulación</td>
                          <td className="py-4 px-4 text-right text-teal-700 dark:text-teal-300">${stats.totalTitPaid.toLocaleString()}</td>
                          <td className="py-4 px-4 text-right text-orange-600 dark:text-orange-400">${stats.totalTitOwed.toLocaleString()}</td>
                          <td className="py-4 px-4 text-right text-[#222222] dark:text-white rounded-br-lg">${(stats.totalTitPaid + stats.totalTitOwed).toLocaleString()}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <p className="text-gray-500 dark:text-gray-400">No hay ingresos de titulación este año.</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* ── TAB: PAGOS LIBRES ─────────────────────────────────────────────── */}
        {activeTab === 'libres' && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-6">
            {loadingLibres ? (
              <LoadingSkeleton type="table" text="Cargando pagos libres..." />
            ) : errorLibres ? null : libres.length === 0 ? (
              <div className="text-center py-16 flex flex-col items-center bg-white dark:bg-[#181e25] rounded-[20px] border border-[#f2f3f5] dark:border-[rgba(255,255,255,0.08)]">
                <div className="bg-[#bfdbfe] dark:bg-[#1d4ed8]/30 text-[#1456f0] dark:text-[#60a5fa] w-20 h-20 rounded-[20px] flex items-center justify-center mb-4"><CreditCard size={36} /></div>
                <h3 className="text-xl font-semibold tabular-nums break-words text-[#222222] dark:text-gray-100 mb-2" style={{ fontFamily: 'var(--font-display)' }}>Sin pagos libres</h3>
                <p className="ui-texto-secundario text-sm">No hay cobros libres (sin plan) en este ciclo.</p>
              </div>
            ) : (
              <>
                {/* Summary row */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="min-w-0 bg-[var(--ui-superficie)] p-4 rounded-xl border border-[var(--ui-borde)] flex flex-col justify-center">
                    <span className="mb-1 text-sm font-semibold ui-texto-secundario">Total recaudado</span>
                    <span className="text-xl font-semibold tabular-nums break-words text-[#1456f0] dark:text-[#60a5fa] leading-none mb-1" style={{ fontFamily: 'var(--font-data)' }}>${libresStats.totalLibres.toLocaleString()}</span>
                    {libresStats.totalMonederoLibres > 0 && (
                      <div className="text-[10px] font-bold text-blue-800 dark:text-blue-300 bg-blue-100 dark:bg-blue-800/50 rounded flex items-center gap-1 w-fit px-1.5 py-0.5 border border-blue-200/50">
                        Vía Monedero: ${libresStats.totalMonederoLibres.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 bg-[var(--ui-superficie)] p-4 rounded-xl border border-[var(--ui-borde)] flex flex-col">
                    <span className="mb-1 text-sm font-semibold ui-texto-secundario">Registros</span>
                    <span className="text-xl font-semibold tabular-nums break-words text-[#222222] dark:text-gray-200" style={{ fontFamily: 'var(--font-data)' }}>{libres.length}</span>
                  </div>
                  <div className="min-w-0 bg-[var(--ui-superficie)] p-4 rounded-xl border border-[var(--ui-borde)] flex flex-col">
                    <span className="mb-1 text-sm font-semibold ui-texto-secundario">Alumnos únicos</span>
                    <span className="text-xl font-semibold tabular-nums break-words text-[#222222] dark:text-gray-200" style={{ fontFamily: 'var(--font-data)' }}>{libresStats.uniqueAlumnos}</span>
                  </div>
                </div>

                {/* By concepto */}
                <div className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden">
                  <div className="p-5 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)]">
                    <h2 className="ui-seccion">Por concepto</h2>
                  </div>
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                          <th scope="col" className="py-3 px-4 font-semibold">Concepto</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-center">Registros</th>
                          <th scope="col" className="py-3 px-4 font-semibold text-right">Monto total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {libresStats.sortedConceptos.map(([concepto, data]) => (
                          <tr key={concepto} className="border-b border-gray-50 dark:border-gray-700 hover:bg-[var(--ui-suave)]">
                            <td className="py-3 px-4 font-semibold text-gray-700 dark:text-gray-200">{concepto}</td>
                            <td className="py-3 px-4 text-center text-gray-500 dark:text-gray-400">{data.count}</td>
                            <td className="py-3 px-4 text-right tabular-nums font-bold text-blue-800 dark:text-blue-300">${data.monto.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* By month */}
                {libresStats.sortedMeses.length > 0 && (
                  <div className="min-w-0 bg-[var(--ui-superficie)] rounded-xl border border-[var(--ui-borde)] overflow-hidden">
                    <div className="p-5 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.06)]">
                      <h2 className="ui-seccion">Por mes</h2>
                    </div>
                    <div className="max-w-full overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-[var(--ui-suave)] text-[var(--ui-texto)] text-sm">
                            <th scope="col" className="py-3 px-4 font-semibold">Mes</th>
                            <th scope="col" className="py-3 px-4 font-semibold text-right">Monto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {libresStats.sortedMeses.map(([mes, monto]) => (
                            <tr key={mes} className="border-b border-gray-50 dark:border-gray-700 hover:bg-[var(--ui-suave)]">
                              <td className="py-3 px-4 font-medium text-gray-700 dark:text-gray-200">{mes}</td>
                              <td className="py-3 px-4 text-right tabular-nums font-semibold text-blue-800 dark:text-blue-300">${Number(monto).toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-gray-50 dark:bg-gray-900/50 font-bold">
                            <td className="py-3 px-4 text-gray-800 dark:text-gray-100">Total</td>
                            <td className="py-3 px-4 text-right text-blue-700 dark:text-blue-300">${libresStats.totalLibres.toLocaleString()}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}

      </div>
    </div>
  );
}
