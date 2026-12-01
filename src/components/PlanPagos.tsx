import SelectorBusqueda from './ui/SelectorBusqueda';
import BarraConsultaPlanesPago from './planesPago/BarraConsultaPlanesPago';
import CabeceraPlanesAlumno from './planesPago/CabeceraPlanesAlumno';
import ModalVinculacionFinanciera from './recibos/ModalVinculacionFinanciera';
import { periodosFinancieros, periodoPlan, filtrarPeriodoPlanes, conceptosFinancieros, describirPlan, TODOS_PERIODOS } from '../finanzas/consulta';
import { guardarObservacionFinanciera, refrescarPlanFinanciero } from '../services/consultaFinancieraService';
import { useProteccionCaptura } from '../app/ProteccionCaptura';
import { puedeCobrar } from '../app/capacidades';
import ModalConfirmacion from './ui/ModalConfirmacion';
import React, { useId, useState, useRef, useEffect } from 'react';
import { X, Edit, DollarSign, Save, Printer, Loader2, Plus, Link2, FileText, Trash2 } from 'lucide-react';
import { PaymentPlan, Alumno, CicloEscolar } from '../types';
import { isPaid, getMaxFolioCounter, getCyclePrefix, toTitleCase } from '../utils';
import { formatGrado } from '../utils/formatUtils';
import { estatusVisiblePlanPago } from '../utils/estatusPlanPago';
import { indicesRestablecidosPlan, referenciaHistoricaRequiereRevision } from '../finanzas/cambiosEstatusPlan';
import { resolverCicloPlanPagoImportado, tipoPeriodoPlanPago, validarCicloPlanPago, validarPeriodicidadAcademicaPlanPago } from '../utils/cicloPlanPago';
import { cargarPeriodicidadAcademicaAlumno, tieneVinculoExplicitoPlan } from '../services/asociacionPlanPagoService';
import { supabase, fetchAllSupabase } from '../lib/supabase';
import { useAppStore } from '../store/useAppStore';
import jsPDF from 'jspdf';
import { toPng } from 'html-to-image';
import toast from 'react-hot-toast';
import RevisarAsociacionPlanPago from './planesPago/RevisarAsociacionPlanPago';
import SelectorCicloPlanPago from './planesPago/SelectorCicloPlanPago';
import { useCicloModulo } from '../hooks/useCicloModulo';
import { buscarPlanesPago, ordenarHistorialPlanes } from '../utils/planesPagoVista';
import EstadoVacioPlanesPago from './planesPago/EstadoVacioPlanesPago';
import DialogoFormularioPlanPago from './planesPago/DialogoFormularioPlanPago';
import DatosFormularioPlanPago from './planesPago/DatosFormularioPlanPago';
import PagosProgramadosPlan, { MAX_PAGOS_EDITABLES, totalPagosProgramados, ultimaPosicionOcupada } from './planesPago/PagosProgramadosPlan';
import './planesPago/formularioPlanPago.css';

const generateFolioForPlan = (alumnoId: string, tipoPlan: string, cicloNombre: string, allPlans: PaymentPlan[]) => {
  const prefix = getCyclePrefix(cicloNombre);
  let folioNum = '';
  
  const studentPlans = allPlans.filter(p => p.alumno_id === alumnoId && p.no_plan_pagos);
  if (studentPlans.length > 0) {
     for (const p of studentPlans) {
        const parts = p.no_plan_pagos!.split('-');
        if (parts.length > 1) {
           if (parts[0] === 'PP') {
              if (/^\d+$/.test(parts[1])) folioNum = parts[1];
           } else {
              folioNum = parts[1];
           }
           if (folioNum && /^\d+$/.test(folioNum)) break;
        }
     }
  }

  if (!folioNum || !/^\d+$/.test(folioNum)) {
     folioNum = (getMaxFolioCounter(allPlans) + 1).toString().padStart(3, '0');
  }

  const tipo = tipoPlan || 'Cuatrimestral';
  let suffix = '';
  if (tipo.toLowerCase().includes('titulaci')) {
     suffix = '-TIT';
  } else if (tipo.toLowerCase().includes('especialidad')) {
     suffix = '-ESP';
  }

  return `${prefix}-${folioNum}${suffix}`;
};

const DEFAULT_ESPECIALIDAD_DESGLOSE = [
  { cantidad: 3, concepto: 'INSCRIPCIONES', costo_unitario: 1900 },
  { cantidad: 3, concepto: 'GASTOS ADMINISTRATIVOS', costo_unitario: 1200 },
  { cantidad: 9, concepto: 'MÓDULOS QUE CONSTA LA ESPECIALIDAD', costo_unitario: 2444 },
  { cantidad: 1, concepto: 'CERTIFICADO TOTAL DE LICENCIATURA', costo_unitario: 2572 },
  { cantidad: 1, concepto: 'CERTIFICADO TOTAL DE ESPECIALIDAD', costo_unitario: 2282 },
  { cantidad: 1, concepto: 'TÍTULO', costo_unitario: 3763 },
  { cantidad: 1, concepto: 'DIPLOMA DE ESPECIALIDAD', costo_unitario: 3763 },
  { cantidad: 1, concepto: 'CEREMONIA DE GRADO', costo_unitario: 4826 },
].map(item => ({...item, costo_total: item.cantidad * item.costo_unitario }));

const monedaPlan = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

const EspecialidadDesgloseTable = ({ form, setForm, isEditing = true }: { form: Partial<PaymentPlan>, setForm: (val: Partial<PaymentPlan>) => void, isEditing?: boolean }) => {
  const desgloseId = useId();
  const desglose = Array.isArray(form.desglose_conceptos) && form.desglose_conceptos.length > 0 
      ? form.desglose_conceptos 
      : DEFAULT_ESPECIALIDAD_DESGLOSE;
      
  const dtb = form.desglose_total_bruto ?? desglose.reduce((acc: number, item: any) => acc + item.costo_total, 0);
  const dp = form.desglose_descuento_porcentaje ?? 0;
  const dm = form.desglose_descuento_monto ?? (dtb * (dp / 100));
  const dtn = form.desglose_total_neto ?? (dtb - dm);

  // Initialize if empty or update if beca_porcentaje changes
  React.useEffect(() => {
    const defaultDesglose = (!form.desglose_conceptos || form.desglose_conceptos.length === 0) ? DEFAULT_ESPECIALIDAD_DESGLOSE : desglose;
    const match = form.beca_porcentaje?.match(/(\d+(\.\d+)?)/);
    const becaPct = match ? parseFloat(match[0]) : dp;
    
    // Only update if there are changes we need to propagate
    if ((!form.desglose_conceptos || form.desglose_conceptos.length === 0) || (becaPct !== dp)) {
      const b = form.desglose_total_bruto ?? defaultDesglose.reduce((acc: number, item: any) => acc + item.costo_total, 0);
      const m = b * (becaPct / 100);
      const n = b - m;
      setForm({ ...form, desglose_conceptos: defaultDesglose, desglose_total_bruto: b, desglose_descuento_porcentaje: becaPct, desglose_descuento_monto: m, desglose_total_neto: n });
    }
  }, [form.beca_porcentaje]);

  const updateItem = (index: number, field: string, value: number | string) => {
    const newDesglose = [...desglose];
    newDesglose[index] = { ...newDesglose[index], [field]: value };
    if (field === 'cantidad' || field === 'costo_unitario') {
       newDesglose[index].costo_total = Number(newDesglose[index].cantidad) * Number(newDesglose[index].costo_unitario);
    }
    recalculate(newDesglose, form.desglose_descuento_porcentaje || 0);
  };
  
  const removeItem = (index: number) => {
    const newDesglose = desglose.filter((_: any, i: number) => i !== index);
    recalculate(newDesglose, form.desglose_descuento_porcentaje || 0);
  };
  
  const addItem = () => {
    const newDesglose = [...desglose, { cantidad: 1, concepto: '', costo_unitario: 0, costo_total: 0 }];
    recalculate(newDesglose, form.desglose_descuento_porcentaje || 0);
  };

  const updateDescuento = (pct: number) => {
    recalculate(desglose, pct);
  };

  const recalculate = (currentDesglose: any[], pct: number) => {
    const bruto = currentDesglose.reduce((acc: number, item: any) => acc + Number(item.costo_total), 0);
    const monto = bruto * (pct / 100);
    const neto = bruto - monto;
    setForm({ 
      ...form, 
      beca_porcentaje: pct > 0 ? `${pct}%` : '0%', // Sync with external 
      desglose_conceptos: currentDesglose,
      desglose_total_bruto: bruto,
      desglose_descuento_porcentaje: pct,
      desglose_descuento_monto: monto,
      desglose_total_neto: neto
    });
  };

  const [pagosADividir, setPagosADividir] = React.useState(MAX_PAGOS_EDITABLES);
  const [isDistributed, setIsDistributed] = React.useState(false);

  const distribuir = () => {
    if (pagosADividir < 1 || pagosADividir > MAX_PAGOS_EDITABLES) return;
    const montoPorPago = Number((dtn / pagosADividir).toFixed(2));
    
    const updates: any = {};
    for (let i = 1; i <= MAX_PAGOS_EDITABLES; i++) {
       if (i <= pagosADividir) {
          updates[`concepto_${i}`] = i === 1 ? '1ER PAGO' : i === 2 ? '2DO PAGO' : i === 3 ? '3ER PAGO' : i === 4 ? '4TO PAGO' : i === 5 ? '5TO PAGO' : i === 6 ? '6TO PAGO' : i === 7 ? '7MO PAGO' : i === 8 ? '8VO PAGO' : i === 9 ? '9NO PAGO' : i === 10 ? '10MO PAGO' : i === 11 ? '11VO PAGO' : i === 12 ? '12VO PAGO' : i === 13 ? '13VO PAGO' : i === 14 ? '14VO PAGO' : i === 15 ? '15VO PAGO' : `${i}VO PAGO`;
          updates[`cantidad_${i}`] = montoPorPago;
          const estatusKey = `estatus_${i}` as keyof typeof form;
          updates[`estatus_${i}`] = form[estatusKey] || 'PENDIENTE';
       } else {
          updates[`concepto_${i}`] = '';
          updates[`cantidad_${i}`] = null;
          updates[`estatus_${i}`] = '';
          updates[`fecha_${i}`] = '';
       }
    }
    setForm({ ...form, ...updates });
    setIsDistributed(true);
    setTimeout(() => setIsDistributed(false), 2500);
  };

  return (
    <section className="plan-pago-seccion" aria-labelledby={desgloseId}>
      <div className="ui-cabecera-seccion items-center">
        <h3 id={desgloseId} className="ui-seccion">Desglose de servicios de especialidad</h3>
        <button onClick={addItem} type="button" className="ui-boton ui-boton-secundario">
          <Plus size={16} aria-hidden="true" /> Añadir concepto
        </button>
      </div>
      {desglose.map((item: any, idx: number) => {
        const id = `${desgloseId}-${idx}`;
        return <div key={idx} className="plan-pago-fila plan-pago-fila-servicio">
          <div className="plan-pago-campo plan-pago-concepto">
            <label htmlFor={`${id}-concepto`}>Concepto</label>
            <input id={`${id}-concepto`} className="ui-campo w-full" value={item.concepto}
              onChange={e => updateItem(idx, 'concepto', e.target.value)} />
          </div>
          <div className="plan-pago-campo">
            <label htmlFor={`${id}-cantidad`}>Cantidad</label>
            <input id={`${id}-cantidad`} type="number" min="1" className="ui-campo w-full text-right" value={item.cantidad}
              onChange={e => updateItem(idx, 'cantidad', Number(e.target.value))} />
          </div>
          <div className="plan-pago-campo">
            <label htmlFor={`${id}-costo`}>Costo unitario ($)</label>
            <input id={`${id}-costo`} type="number" step="0.01" className="ui-campo w-full text-right" value={item.costo_unitario}
              onChange={e => updateItem(idx, 'costo_unitario', Number(e.target.value))} />
          </div>
          <div className="text-sm">
            <p className="ui-texto-secundario">Subtotal</p>
            <p className="font-semibold tabular-nums">{monedaPlan.format(Number(item.costo_total))}</p>
          </div>
          <button onClick={() => removeItem(idx)} type="button" className="ui-boton ui-boton-discreto justify-self-end self-end"
            aria-label={`Quitar concepto ${idx + 1}`}><Trash2 size={16} aria-hidden="true" /></button>
        </div>;
      })}
      <div className="grid grid-cols-2 items-start gap-3 rounded-lg bg-[var(--ui-suave)] p-3 sm:grid-cols-4">
        <div>
          <p className="ui-texto-secundario text-sm">Total bruto</p>
          <p className="font-semibold tabular-nums">{monedaPlan.format(Number(dtb))}</p>
        </div>
        <div className="plan-pago-campo">
          <label htmlFor={`${desgloseId}-descuento`}>Descuento (%)</label>
          <input id={`${desgloseId}-descuento`} type="number" step="0.1" className="ui-campo w-full max-w-24"
            value={dp} onChange={e => updateDescuento(Number(e.target.value))} />
        </div>
        <div>
          <p className="ui-texto-secundario text-sm">Importe del descuento</p>
          <p className="font-semibold tabular-nums">{monedaPlan.format(-Number(dm))}</p>
        </div>
        <div>
          <p className="ui-texto-secundario text-sm">Total neto</p>
          <p className="font-semibold tabular-nums">{monedaPlan.format(Number(dtn))}</p>
        </div>
      </div>
      {isEditing && <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="plan-pago-campo">
          <label htmlFor={`${desgloseId}-pagos`}>Número de pagos</label>
          <input id={`${desgloseId}-pagos`} type="number" min="1" max={MAX_PAGOS_EDITABLES}
            className="ui-campo w-24" value={pagosADividir} onChange={e => setPagosADividir(Number(e.target.value))} />
        </div>
        <button onClick={distribuir} type="button" className="ui-boton ui-boton-secundario" disabled={pagosADividir < 1 || pagosADividir > MAX_PAGOS_EDITABLES}>
          {isDistributed ? 'Pagos distribuidos' : 'Distribuir total neto'}
        </button>
      </div>}
    </section>
  );

};

interface PlanPagosProps {
  origenComunicados?: boolean;
  initialAlumnoId?: string | null;
  initialPlanId?: string | null;
  onBack: () => void;
  onSavePlan: (plan: PaymentPlan) => Promise<boolean> | boolean;
  onDeletePlan?: (planId: string) => void;
  onGoToPagos?: (alumnoId: string, conceptoIdx: number, planId?: string) => void;
  onViewReceipt?: (folio: string, alumnoId: string) => void;
  onBackToFicha?: (alumnoId: string) => void;
  onBackToReceipt?: () => void;
}

export default function PlanPagos({ initialAlumnoId, initialPlanId, origenComunicados = false, onBack, onSavePlan, onDeletePlan, onGoToPagos, onViewReceipt, onBackToFicha, onBackToReceipt }: PlanPagosProps) {
  const {
    currentUser, plans: allPlans, alumnos, ciclos, activeCicloId: cicloGlobalId, catalogos, plantillas, setPlans, refreshPlans, carreras, appConfig
  } = useAppStore();

  const [activeCicloId, setCicloAltaId] = useCicloModulo('planes-pago-alta', ciclos, cicloGlobalId, currentUser?.id);

  const nombresCarreras = carreras.map(c => c.nombre).sort((a, b) => a.localeCompare(b, 'es-MX'));

  const activeCiclo = ciclos.find(c => c.id === activeCicloId);
  const cicloParaAlta = (tipo: string | null | undefined, elegidoId: string | undefined) => {
    // Un ID escogido nunca se reemplaza silenciosamente por otro ciclo homónimo.
    if (elegidoId) return ciclos.find(ciclo => ciclo.id === elegidoId);
    return tipoPeriodoPlanPago(tipo)
      ? resolverCicloPlanPagoImportado(ciclos, activeCiclo?.nombre || '', tipo || '')
      : activeCiclo;
  };
  const validarAltaAcademica = async (alumnoId: string, ciclo: CicloEscolar | undefined, tipo: string) => {
    const errorCiclo = validarCicloPlanPago(ciclo, tipo);
    if (errorCiclo) throw new Error(errorCiclo);
    if (!tipoPeriodoPlanPago(tipo)) return;
    const programa = await cargarPeriodicidadAcademicaAlumno(alumnoId);
    const errorAcademico = validarPeriodicidadAcademicaPlanPago(ciclo, tipo, programa.tipoPeriodo);
    if (errorAcademico) throw new Error(errorAcademico);
  };
  // La consulta financiera incluye todos los planes; el ciclo exacto se elige al guardar.
  const plans = allPlans;
  const clavePeriodo = `finanzas-periodo:${currentUser?.id || 'sesion'}`;
  const [periodoConsulta, setPeriodoConsulta] = useState(() => {
    const destino = allPlans.find(p => p.id === initialPlanId) || ordenarHistorialPlanes(allPlans.filter(p => !initialAlumnoId || p.alumno_id === initialAlumnoId), ciclos)[0];
    return initialPlanId || initialAlumnoId ? destino ? periodoPlan(destino, ciclos) : '' : localStorage.getItem(clavePeriodo) || (destino ? periodoPlan(destino, ciclos) : '');
  });
  const planesConsulta = filtrarPeriodoPlanes(plans, ciclos, periodoConsulta);
  const planesRecientes = ordenarHistorialPlanes(planesConsulta, ciclos);
  useEffect(() => { if (periodoConsulta) localStorage.setItem(clavePeriodo, periodoConsulta); }, [periodoConsulta, clavePeriodo]);
  useEffect(() => { if (!periodoConsulta && allPlans.length) setPeriodoConsulta(periodoPlan(ordenarHistorialPlanes(allPlans, ciclos)[0], ciclos)); }, [allPlans, ciclos, periodoConsulta]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => {
    if (initialPlanId && plans.find(p => p.id === initialPlanId)) {
      return initialPlanId;
    }
    if (initialAlumnoId) {
      const match = planesRecientes.find(p => p.alumno_id === initialAlumnoId);
      if (match) return match.id;
    }
    const savedId = localStorage.getItem('lastSelectedPlanId');
    if (savedId && plans.find(p => p.id === savedId)) return savedId;
    return planesRecientes[0]?.id || '';
  });
  const alumnoSeleccionado = allPlans.find(p => p.id === selectedPlanId)?.alumno_id;
  const planVisibleId = planesConsulta.some(plan => plan.id === selectedPlanId)
    ? selectedPlanId : (alumnoSeleccionado ? planesRecientes.find(p => p.alumno_id === alumnoSeleccionado)?.id : planesRecientes[0]?.id) || '';
  const planVisibleRef = useRef(planVisibleId); planVisibleRef.current = planVisibleId;
  const [vinculosPorIndice, setVinculosPorIndice] = useState<Record<number, Array<{ folio: string; importe: number }>>>({});
  const [revisionVinculos, setRevisionVinculos] = useState(0);

  useEffect(() => {
    let vigente = true;
    setVinculosPorIndice({});
    if (!planVisibleId) return () => { vigente = false; };
    const cargar = async () => {
      const { data: vinculos, error } = await supabase.from('planes_pago_vinculos_recibo')
        .select('indice_concepto, importe, recibo_detalle_id')
        .eq('plan_id', planVisibleId).is('anulado_en', null);
      if (error) throw error;
      const idsDetalle = [...new Set((vinculos || []).map(vinculo => vinculo.recibo_detalle_id))];
      if (!idsDetalle.length) { if (vigente) setVinculosPorIndice({}); return; }
      const { data: detalles, error: errorDetalles } = await supabase.from('recibos_detalles')
        .select('id, recibo_id').in('id', idsDetalle);
      if (errorDetalles) throw errorDetalles;
      const idsRecibo = [...new Set((detalles || []).map(detalle => detalle.recibo_id))];
      if (!idsRecibo.length) return;
      const { data: recibos, error: errorRecibos } = await supabase.from('recibos')
        .select('id, folio, estatus').in('id', idsRecibo);
      if (errorRecibos) throw errorRecibos;
      const reciboPorId = new Map((recibos || []).map(recibo => [recibo.id, recibo]));
      const detallePorId = new Map((detalles || []).map(detalle => [detalle.id, detalle]));
      const porIndice: Record<number, Array<{ folio: string; importe: number }>> = {};
      (vinculos || []).forEach(vinculo => {
        const detalle = detallePorId.get(vinculo.recibo_detalle_id);
        const recibo = detalle && reciboPorId.get(detalle.recibo_id);
        if (!recibo || recibo.estatus !== 'ACTIVO') return;
        const indice = Number(vinculo.indice_concepto);
        (porIndice[indice] ||= []).push({ folio: String(recibo.folio), importe: Number(vinculo.importe) });
      });
      if (vigente) setVinculosPorIndice(porIndice);
    };
    void cargar().catch(error => { if (vigente) toast.error(`No se pudieron consultar los recibos vinculados: ${error.message}`); });
    return () => { vigente = false; };
  }, [planVisibleId, revisionVinculos]);

  const [searchTerm, setSearchTerm] = useState<string>(() => {
    if (initialAlumnoId) {
      const match = planesRecientes.find(p => p.alumno_id === initialAlumnoId);
      if (match) return match.nombre_alumno || '';
    }
    const savedId = localStorage.getItem('lastSelectedPlanId');
    const savedPlan = savedId ? plans.find(p => p.id === savedId) : null;
    if (savedPlan) return savedPlan.nombre_alumno || '';
    return planesRecientes[0]?.nombre_alumno || '';
  });
  const destinoInicialAplicado = useRef(false);
  useEffect(() => {
    if (destinoInicialAplicado.current || (!initialPlanId && !initialAlumnoId)) return;
    const destino = (initialPlanId && allPlans.find(plan => plan.id === initialPlanId))
      || (initialAlumnoId && ordenarHistorialPlanes(allPlans, ciclos).find(plan => plan.alumno_id === initialAlumnoId));
    if (!destino) return;
    setPeriodoConsulta(periodoPlan(destino, ciclos));
    destinoInicialAplicado.current = true;
    setSelectedPlanId(destino.id);
    setSearchTerm(destino.nombre_alumno || alumnos.find(alumno => alumno.id === destino.alumno_id)?.nombre_completo || '');
  }, [initialPlanId, initialAlumnoId, planesRecientes, plans, alumnos]);

  useEffect(() => {
    if (planVisibleId && selectedPlanId !== planVisibleId) setSelectedPlanId(planVisibleId);
  }, [planVisibleId, selectedPlanId]);

  useEffect(() => {
    if (selectedPlanId) {
      localStorage.setItem('lastSelectedPlanId', selectedPlanId);
    }
  }, [selectedPlanId]);
  
  // Permisos por rol:
  // - ADMINISTRADOR: acceso total (crear, editar, eliminar)
  // - CAJERO: puede crear y editar planes (no puede eliminar)
  // - COORDINADOR: puede crear y editar planes (no puede eliminar)
  const isCoord = currentUser.rol === 'COORDINADOR CONTROL ESCOLAR'
    || currentUser.rol === 'COORDINADOR FINANCIERO'
    || currentUser.rol === 'COORDINADOR RECURSOS HUMANOS'
    || currentUser.rol === 'COORDINADOR ACADEMICO';
  const canManagePlans = currentUser.rol === 'ADMINISTRADOR' || currentUser.rol === 'CAJERO' || isCoord;
  const canEditPlan    = currentUser.rol === 'ADMINISTRADOR' || currentUser.rol === 'CAJERO' || isCoord;
  const canDeletePlan  = currentUser.rol === 'ADMINISTRADOR';
  const canConciliarHistoricos = currentUser.rol === 'ADMINISTRADOR'
    || currentUser.rol === 'COORDINADOR FINANCIERO';

  // Modal States
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const guardandoPlan = useRef(false);
  const [isEditPlanModalOpen, setIsEditPlanModalOpen] = useState(false);
  const [isNewPlanModalOpen, setIsNewPlanModalOpen] = useState(false);
  const [revisandoAsociacion, setRevisandoAsociacion] = useState(false);
  const [cicloDestinoRevisionId, setCicloDestinoRevisionId] = useState('');
  const [eliminandoPlan, setEliminandoPlan] = useState(false);
  const [deleteConfirmPlanId, setDeleteConfirmPlanId] = useState<string | null>(null);
  const [selectedPaymentIndex, setSelectedPaymentIndex] = useState<number>(1);
  const [paymentInput, setPaymentInput] = useState('');
  // Vincular recibo state
  const [paymentModalTab, setPaymentModalTab] = useState<'manual' | 'vincular'>('manual');
  const [guardandoEstatus, setGuardandoEstatus] = useState(false);
  const guardandoEstatusRef = useRef(false);
  const estatusOriginal = useRef({ raw: '', visible: '' });
  const [customMaxPayments, setCustomMaxPayments] = useState<number>(0);

  const [editForm, setEditForm] = useState<Partial<PaymentPlan>>({});
  const [newPlanForm, setNewPlanForm] = useState<Partial<PaymentPlan>>({});
  const [cicloElegidoManualmente, setCicloElegidoManualmente] = useState(false);
  const cicloManualRef = useRef(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  
  const [planAcademicoNuevo, setPlanAcademicoNuevo] = useState<{ alumnoId: string; nombre: string; periodo: string } | null>(null);
  const [periodicidadAcademicaEdicion, setPeriodicidadAcademicaEdicion] = useState('');
  const [cicloPropuestoEdicionId, setCicloPropuestoEdicionId] = useState('');
  const [filasAlta, setFilasAlta] = useState(0);
  const borradorAltaInicial = useRef('');
  const solicitudAlumnoAlta = useRef(0);
  const consultaRef = useRef<HTMLDivElement>(null);

  const planFormularioBase = plans.find(plan => plan.id === planVisibleId) || planesRecientes[0];
  const hayCambiosPlan = Boolean(
    (isEditPlanModalOpen && planFormularioBase && JSON.stringify(editForm) !== JSON.stringify(planFormularioBase))
    || (isNewPlanModalOpen && JSON.stringify(newPlanForm) !== borradorAltaInicial.current)
    || (isPaymentModalOpen && paymentModalTab === 'manual' && paymentInput !== estatusOriginal.current.visible)
  );
  const solicitarSalida = useProteccionCaptura(hayCambiosPlan, isSavingPlan || eliminandoPlan || guardandoEstatus);

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const pendientes = new Set<string>();
    const actualizar = (payload?: any) => {
      const id = payload?.new?.plan_id || payload?.old?.plan_id || (payload?.table === 'planes_pago' && (payload?.new?.id || payload?.old?.id)) || planVisibleRef.current;
      if (id) pendientes.add(id);
      if (temporizador) clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        const ids = [...pendientes]; pendientes.clear();
        void Promise.all(ids.map(id => refrescarPlanFinanciero(id, true))).catch(() => toast.error('No se pudo actualizar el plan. Reintenta la consulta.'));
        setRevisionVinculos(v => v+1);
      }, 350);
    };
    const canal = supabase.channel(`planes-pago-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planes_pago' }, actualizar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planes_pago_detalles' }, actualizar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'planes_pago_vinculos_recibo' }, actualizar).subscribe();
    const alVolver = () => { if (document.visibilityState === 'visible') actualizar(); };
    window.addEventListener('focus', alVolver); document.addEventListener('visibilitychange', alVolver);
    return () => { if (temporizador) clearTimeout(temporizador); window.removeEventListener('focus', alVolver); document.removeEventListener('visibilitychange', alVolver); void supabase.removeChannel(canal); };
  }, []);

  const seleccionarAlumnoNuevoPlan = async (alumno: Alumno) => {
    cicloManualRef.current = false;
    setCicloElegidoManualmente(false);
    setNewPlanForm(prev => ({ ...prev, alumno_id: alumno.id,
      nombre_alumno: alumno.nombre_completo,
      licenciatura: alumno.carrera_nombre || alumno.licenciatura,
      grado_turno: `${formatGrado(alumno.grado_actual)} / ${alumno.turno}` }));
    const consulta = ++solicitudAlumnoAlta.current;
    setPlanAcademicoNuevo(null);
    try {
      const programa = await cargarPeriodicidadAcademicaAlumno(alumno.id);
      if (consulta !== solicitudAlumnoAlta.current) return;
      const tipo = tipoPeriodoPlanPago(programa.tipoPeriodo);
      if (!tipo) return;
      setPlanAcademicoNuevo({ alumnoId: alumno.id, nombre: programa.planNombre, periodo: programa.tipoPeriodo });
      setNewPlanForm(prev => {
        if (prev.alumno_id !== alumno.id) return prev;
        const tipoPlan = prev.tipo_plan === 'Cuatrimestral' || prev.tipo_plan === 'Semestral'
          ? tipo === 'semestral' ? 'Semestral' : 'Cuatrimestral' : prev.tipo_plan;
        if (cicloManualRef.current || !tipoPeriodoPlanPago(tipoPlan)) return { ...prev, tipo_plan: tipoPlan };
        const cicloCorrespondiente = resolverCicloPlanPagoImportado(ciclos, activeCiclo?.nombre || '', tipoPlan);
        return { ...prev, tipo_plan: tipoPlan, ciclo_id: cicloCorrespondiente?.id || '' };
      });
    } catch (error) {
      if (consulta === solicitudAlumnoAlta.current) toast.error(error instanceof Error ? error.message : 'No se pudo comprobar el plan académico.');
    }
  };


  const applyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const template = plantillas.find(p => p.id === templateId);
    if (template) {
      setFilasAlta(prev => Math.max(prev, Math.min(MAX_PAGOS_EDITABLES, ultimaPosicionOcupada(template))));
      const cicloSugerido = template.ciclo_id
        ? ciclos.find(ciclo => ciclo.id === template.ciclo_id)
        : resolverCicloPlanPagoImportado(ciclos,
          ciclos.find(ciclo => ciclo.id === newPlanForm.ciclo_id)?.nombre || activeCiclo?.nombre || '', template.tipo_plan);
      setNewPlanForm(prev => ({
        ...prev,
        tipo_plan: template.tipo_plan,
        ciclo_id: cicloElegidoManualmente ? prev.ciclo_id : cicloSugerido?.id || prev.ciclo_id,
        concepto_1: template.concepto_1, fecha_1: template.fecha_1, cantidad_1: template.cantidad_1,
        concepto_2: template.concepto_2, fecha_2: template.fecha_2, cantidad_2: template.cantidad_2,
        concepto_3: template.concepto_3, fecha_3: template.fecha_3, cantidad_3: template.cantidad_3,
        concepto_4: template.concepto_4, fecha_4: template.fecha_4, cantidad_4: template.cantidad_4,
        concepto_5: template.concepto_5, fecha_5: template.fecha_5, cantidad_5: template.cantidad_5,
        concepto_6: template.concepto_6, fecha_6: template.fecha_6, cantidad_6: template.cantidad_6,
        concepto_7: template.concepto_7, fecha_7: template.fecha_7, cantidad_7: template.cantidad_7,
        concepto_8: template.concepto_8, fecha_8: template.fecha_8, cantidad_8: template.cantidad_8,
        concepto_9: template.concepto_9, fecha_9: template.fecha_9, cantidad_9: template.cantidad_9,
        concepto_10: template.concepto_10, fecha_10: template.fecha_10, cantidad_10: template.cantidad_10,
        concepto_11: template.concepto_11, fecha_11: template.fecha_11, cantidad_11: template.cantidad_11,
        concepto_12: template.concepto_12, fecha_12: template.fecha_12, cantidad_12: template.cantidad_12,
        concepto_13: template.concepto_13, fecha_13: template.fecha_13, cantidad_13: template.cantidad_13,
        concepto_14: template.concepto_14, fecha_14: template.fecha_14, cantidad_14: template.cantidad_14,
        concepto_15: template.concepto_15, fecha_15: template.fecha_15, cantidad_15: template.cantidad_15,
      }));
    }
  };

  // Usa los conceptos del catálogo configurable; fallback al listado estático si no hay catálogo
  const CONCEPTOS_CATALOGO = (catalogos?.conceptos?.length
    ? [...catalogos.conceptos]
    : [
      'INSCRIPCIÓN', 'REINSCRIPCIÓN', '1ER PAGO', '2DO PAGO', '3ER PAGO', '4TO PAGO',
      '5TO PAGO', '6TO PAGO', '7MO PAGO', '8VO PAGO', 'CONSTANCIAS RENOVACIÓN DE BECA',
      'SEGURO ESTUDIANTIL', 'CREDENCIAL', 'OTROS'
    ]).sort((a, b) => a.localeCompare(b));

  const formatDate = (dateString: string | undefined) => {
    if (!dateString) return '';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateString)) return dateString;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
      const [y, m, d] = dateString.split('-');
      return `${d}/${m}/${y}`;
    }
    return dateString;
  };

  // PDF Generation State
  const printRef = useRef<HTMLDivElement>(null);
  const cotizacionRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  const handleGeneratePDF = async () => {
    if (!printRef.current) return;
    setIsGeneratingPDF(true);
    
    // Guardar estilos originales
    const originalWidth = printRef.current.style.width;
    const originalMinWidth = printRef.current.style.minWidth;
    const originalMaxWidth = printRef.current.style.maxWidth;
    const originalPadding = printRef.current.style.padding;
    const originalOverflow = printRef.current.style.overflow;

    try {
      // Forzar dimensiones de escritorio (Letter/A4) para el PDF
      printRef.current.style.width = '816px';
      printRef.current.style.minWidth = '816px';
      printRef.current.style.maxWidth = '816px';
      printRef.current.style.padding = '32px';
      printRef.current.style.overflow = 'visible';
      
      // Dar un pequeño respiro para que el navagador re-renderice el DOM con los nuevos tamaños
      await new Promise(r => setTimeout(r, 150));

      const dataUrl = await toPng(printRef.current, {
        quality: 1.0,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        width: 816,
        height: printRef.current.scrollHeight,
        style: { transform: 'scale(1)', margin: '0' },
        filter: (node) => {
          if (node instanceof HTMLElement) {
            return node.getAttribute('data-html2canvas-ignore') !== 'true';
          }
          return true;
        }
      });

      const pdf = new jsPDF('p', 'mm', 'letter');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfMaxHeight = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const printWidth = pdfWidth - (margin * 2);
      const calculatedPdfHeight = (printRef.current.scrollHeight * printWidth) / 816;

      let finalWidth = printWidth;
      let finalHeight = calculatedPdfHeight;
      let xOffset = margin;

      // Si la tabla es muy larga (ej. 15 filas) escalamos todo para que quepa en 1 sola hoja
      if (calculatedPdfHeight > (pdfMaxHeight - margin * 2)) {
         const ratio = (pdfMaxHeight - margin * 2) / calculatedPdfHeight;
         finalHeight = calculatedPdfHeight * ratio;
         finalWidth = printWidth * ratio;
         xOffset = margin + (printWidth - finalWidth) / 2; // centrar horizontalmente
      }

      pdf.addImage(dataUrl, 'PNG', xOffset, margin, finalWidth, finalHeight);

      // --- SEGUNDA PÁGINA: COTIZACIÓN DE ESPECIALIDAD ---
      if (selectedPlan.tipo_plan === 'Especialidad Completa' && cotizacionRef.current) {
        cotizacionRef.current.style.width = '816px';
        const cDataUrl = await toPng(cotizacionRef.current, {
           quality: 1.0,
           pixelRatio: 2,
           backgroundColor: '#ffffff',
           width: 816,
           height: cotizacionRef.current.scrollHeight,
           style: { transform: 'scale(1)', margin: '0' }
        });

        pdf.addPage();
        const cPdfHeight = (cotizacionRef.current.scrollHeight * printWidth) / 816;
        let cH = cPdfHeight;
        let cW = printWidth;
        let cx = margin;
        
        if (cPdfHeight > (pdfMaxHeight - margin * 2)) {
           const ratio = (pdfMaxHeight - margin * 2) / cPdfHeight;
           cH = cPdfHeight * ratio;
           cW = printWidth * ratio;
           cx = margin + (printWidth - cW) / 2;
        }

        pdf.addImage(cDataUrl, 'PNG', cx, margin, cW, cH);
      }
      // ----------------------------------------------------

      pdf.save(`Plan_Pagos_${selectedPlan.nombre_alumno.replace(/\s+/g, '_')}.pdf`);
    } catch (error) {
      console.error('Error generating PDF', error);
    } finally {
      // Restaurar estilos responsivos
      if (printRef.current) {
        printRef.current.style.width = originalWidth;
        printRef.current.style.minWidth = originalMinWidth;
        printRef.current.style.maxWidth = originalMaxWidth;
        printRef.current.style.padding = originalPadding;
        printRef.current.style.overflow = originalOverflow;
      }
      setIsGeneratingPDF(false);
    }
  };

  const datosFormulario = {
    carreras: nombresCarreras,
    porcentajesBeca: catalogos?.beca_porcentajes,
    tiposBeca: catalogos?.beca_tipos,
    observaciones: catalogos?.observacion_plan?.length ? catalogos.observacion_plan
      : ['Titulación', 'Constancias de renovación de beca', 'Pago de RVOE', '6 Certificaciones', '4 Diplomados'],
  };

  const abrirAlta = () => {
    const borrador: Partial<PaymentPlan> = {
      tipo_plan: 'Cuatrimestral',
      beca_porcentaje: '0%',
      beca_tipo: 'NINGUNA',
      fecha_plan: new Date().toLocaleDateString('es-MX'),
      observaciones: [],
      ciclo_id: activeCicloId || '',
    };
    borradorAltaInicial.current = JSON.stringify(borrador);
    setNewPlanForm(borrador);
    setSelectedTemplateId('');
    setPlanAcademicoNuevo(null);
    setFilasAlta(0);
    cicloManualRef.current = false;
    setCicloElegidoManualmente(false);
    setIsNewPlanModalOpen(true);
  };

  const cerrarAlta = () => {
    solicitudAlumnoAlta.current++;
    setIsNewPlanModalOpen(false);
  };

  const guardarAlta = async () => {
    if (guardandoPlan.current || !newPlanForm.alumno_id) return;
    guardandoPlan.current = true;
    setIsSavingPlan(true);
    try {
      const tipoPlan = newPlanForm.tipo_plan || 'Cuatrimestral';
      const ciclo = cicloParaAlta(tipoPlan, newPlanForm.ciclo_id);
      await validarAltaAcademica(newPlanForm.alumno_id, ciclo, tipoPlan);
      if (!ciclo) return;
      const { desglose_conceptos, desglose_total_bruto, desglose_descuento_porcentaje,
        desglose_descuento_monto, desglose_total_neto, ...captura } = newPlanForm;
      const plan: PaymentPlan = {
        ...captura,
        ...(tipoPlan === 'Especialidad Completa' && { desglose_conceptos, desglose_total_bruto,
          desglose_descuento_porcentaje, desglose_descuento_monto, desglose_total_neto }),
        id: crypto.randomUUID(),
        alumno_id: newPlanForm.alumno_id,
        ciclo_id: ciclo.id,
        ciclo_escolar: ciclo.nombre,
        nombre_alumno: newPlanForm.nombre_alumno || '',
        no_plan_pagos: generateFolioForPlan(newPlanForm.alumno_id, tipoPlan, ciclo.nombre, plans),
        fecha_plan: newPlanForm.fecha_plan || new Date().toLocaleDateString('es-MX'),
        beca_porcentaje: newPlanForm.beca_porcentaje || '0%',
        beca_tipo: newPlanForm.beca_tipo || 'NINGUNA',
        tipo_plan: tipoPlan,
        licenciatura: newPlanForm.licenciatura || '',
        grado_turno: newPlanForm.grado_turno || '',
        observaciones: newPlanForm.observaciones || [],
      };
      if (!await onSavePlan(plan)) return;
      setPeriodoConsulta(periodoPlan(plan, ciclos));
      setSelectedPlanId(plan.id);
      setSearchTerm(plan.nombre_alumno);
      cerrarAlta();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear el plan de pagos.');
    } finally {
      guardandoPlan.current = false;
      setIsSavingPlan(false);
    }
  };

  const programaDetectado = planAcademicoNuevo?.alumnoId === newPlanForm.alumno_id ? planAcademicoNuevo : null;
  const editarAlta = (cambio: Partial<PaymentPlan>) => setNewPlanForm(prev => ({ ...prev, ...cambio }));
  const filasVisiblesAlta = Math.max(filasAlta, ultimaPosicionOcupada(newPlanForm));
  const dialogoAlta = isNewPlanModalOpen && (
    <DialogoFormularioPlanPago titulo="Crear plan de pagos" total={totalPagosProgramados(newPlanForm)}
      guardando={isSavingPlan} puedeGuardar={Boolean(newPlanForm.alumno_id)} textoGuardar="Crear plan"
      onCerrar={() => solicitarSalida(cerrarAlta)} onGuardar={guardarAlta}>
      <DatosFormularioPlanPago {...datosFormulario} plan={newPlanForm} onCambio={editarAlta} onTipo={tipo => {
        const sugerido = resolverCicloPlanPagoImportado(ciclos,
          ciclos.find(ciclo => ciclo.id === newPlanForm.ciclo_id)?.nombre || activeCiclo?.nombre || '', tipo);
        editarAlta({ tipo_plan: tipo, ciclo_id: cicloElegidoManualmente || !tipoPeriodoPlanPago(tipo)
          ? newPlanForm.ciclo_id : sugerido?.id || '' });
      }}>
        <div className="plan-pago-campo sm:col-span-2">
          <label htmlFor="alta-plan-alumno">Alumno</label>
          <SelectorBusqueda id="alta-plan-alumno" etiqueta="Alumno" placeholder="Busca por nombre o matrícula"
            value={newPlanForm.alumno_id || ''} limiteResultados={50} disabled={isSavingPlan}
            opciones={alumnos.map(alumno => ({ value: alumno.id,
              label: [alumno.nombre_completo, alumno.matricula, alumno.carrera_nombre || alumno.licenciatura].filter(Boolean).join(' · ') }))}
            onChange={id => {
              const alumno = alumnos.find(registro => registro.id === id);
              if (alumno) void seleccionarAlumnoNuevoPlan(alumno);
            }} />
          {programaDetectado && <p className="ui-texto-secundario text-sm">
            Plan académico: {programaDetectado.nombre} · {programaDetectado.periodo}
          </p>}
        </div>
        <div className="sm:col-span-2">
          <SelectorCicloPlanPago ciclos={ciclos} cicloId={newPlanForm.ciclo_id || ''}
            tipoPlan={newPlanForm.tipo_plan || 'Cuatrimestral'} nombrePeriodo={activeCiclo?.nombre || ''}
            periodicidadAcademica={programaDetectado?.periodo}
            onChange={id => {
              cicloManualRef.current = true;
              setCicloElegidoManualmente(true);
              setCicloAltaId(id);
              editarAlta({ ciclo_id: id });
            }} />
        </div>
        {plantillas.some(plantilla => plantilla.activo) && <div className="plan-pago-campo sm:col-span-2">
          <label htmlFor="alta-plan-plantilla">Plantilla de pagos (opcional)</label>
          <select id="alta-plan-plantilla" className="ui-campo w-full sm:max-w-md" value={selectedTemplateId}
            onChange={e => applyTemplate(e.target.value)}>
            <option value="">Captura manual</option>
            {plantillas.filter(p => p.activo && (!p.ciclo_id || p.ciclo_id === newPlanForm.ciclo_id))
              .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'))
              .map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </div>}
      </DatosFormularioPlanPago>
      {newPlanForm.tipo_plan === 'Especialidad Completa' &&
        <EspecialidadDesgloseTable form={newPlanForm} setForm={editarAlta} isEditing={false} />}
      <PagosProgramadosPlan plan={newPlanForm} conceptos={CONCEPTOS_CATALOGO} filas={filasVisiblesAlta}
        onCambio={editarAlta} onAgregar={() => setFilasAlta(filasVisiblesAlta + 1)} />
    </DialogoFormularioPlanPago>
  );

  if (!planVisibleId) {
    return (
      <div className="w-full font-sans">
        <EstadoVacioPlanesPago periodo={periodoConsulta} periodos={periodosFinancieros(ciclos,plans)}
          onPeriodo={p=>solicitarSalida(()=>setPeriodoConsulta(p))}
          onHistorial={allPlans.length?()=>solicitarSalida(()=>setPeriodoConsulta(TODOS_PERIODOS)):undefined}
          onCrear={canManagePlans ? abrirAlta : undefined}
          onVolver={onBack} volverTexto={origenComunicados?'Volver a Comunicados':'Volver al Inicio'}
          hayPlanesDelPeriodo={planesConsulta.length>0}
          buscador={planesConsulta.length > 0 && <><label className="w-full max-w-md text-sm font-semibold text-gray-800 dark:text-gray-200">Buscar alumno o plan en este periodo
          <input className="mt-1 h-[42px] w-full rounded-lg border border-gray-300 bg-white px-3 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
        </label>
        {buscarPlanesPago(planesConsulta, alumnos, ciclos, searchTerm).slice(0,30).map(p => <button key={p.id} className="text-left text-blue-700 dark:text-blue-300" onClick={() => setSelectedPlanId(p.id)}>{p.nombre_alumno} · {describirPlan(p, ciclos)}</button>)}</>}/>

        {dialogoAlta}
      </div>
    );
  }

  const selectedPlan = plans.find(p => p.id === planVisibleId) || planesRecientes[0];
  const cicloSugeridoAsociacion = resolverCicloPlanPagoImportado(ciclos,
    selectedPlan.ciclo_escolar || ciclos.find(ciclo => ciclo.id === selectedPlan.ciclo_id)?.nombre || '',
    selectedPlan.tipo_plan || '');
  const requiereRevisionAsociacion = !!cicloSugeridoAsociacion
    && cicloSugeridoAsociacion.id !== selectedPlan.ciclo_id;

  const getAlumnoName = (p: PaymentPlan) => {
    const baseName = p.nombre_alumno || alumnos.find(al => al.id === p.alumno_id)?.nombre_completo || '';
    return `${baseName} (${p.tipo_plan || 'Cuatrimestral'})`;
  };

  const getAlumnoData = (p: PaymentPlan) => {
    const a = alumnos.find(al => al.id === p.alumno_id);
    return {
      licenciatura: p.licenciatura || (a ? a.licenciatura : ''),
      grado_turno: p.grado_turno || (a ? `${formatGrado(a.grado_actual)} / ${a.turno}` : '')
    };
  };

  // ── Navegación Alfabética ──
  const ordenReciente = new Map(planesRecientes.map((plan, indice) => [plan.id, indice]));
  const sortedActivePlans = [...planesConsulta].sort((a, b) => {
    const nombreA = a.nombre_alumno || alumnos.find(alumno => alumno.id === a.alumno_id)?.nombre_completo || '';
    const nombreB = b.nombre_alumno || alumnos.find(alumno => alumno.id === b.alumno_id)?.nombre_completo || '';
    return nombreA.localeCompare(nombreB, 'es', { sensitivity: 'base' })
      || (ordenReciente.get(a.id) ?? 0) - (ordenReciente.get(b.id) ?? 0);
  });

  const currentPlanIndex = sortedActivePlans.findIndex(p => p.id === selectedPlan.id);
  const safeCurrentIndex = currentPlanIndex >= 0 ? currentPlanIndex : 0;
  
  const prevPlan = safeCurrentIndex > 0 ? sortedActivePlans[safeCurrentIndex - 1] : null;
  const nextPlan = safeCurrentIndex < sortedActivePlans.length - 1 ? sortedActivePlans[safeCurrentIndex + 1] : null;

  const jumpToPlan = (plan: PaymentPlan) => solicitarSalida(() => {
    setSelectedPlanId(plan.id);
    setSearchTerm(plan.nombre_alumno || alumnos.find(alumno => alumno.id === plan.alumno_id)?.nombre_completo || '');
    consultaRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  const handleStudentChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const plan = planesConsulta.find(p => p.id === e.target.value);
    if (plan) jumpToPlan(plan);
  };

  const getConceptData = (plan: PaymentPlan, index: number) => {
    const c = conceptosFinancieros(plan).find(c => c.indice === index);
    return c ? { concepto: c.concepto, fecha: c.fecha, cantidad: c.cantidad, estatus: c.estatus } : null;
  };
  const openPaymentModal = (index: number) => {
    setSelectedPaymentIndex(index);
    const data = getConceptData(selectedPlan, index);
    const visible = estatusVisiblePlanPago(data?.estatus, data?.cantidad, vinculosPorIndice[index] || []);
    estatusOriginal.current = { raw: data?.estatus || 'PENDIENTE', visible };
    setPaymentInput(visible); setPaymentModalTab('manual'); setIsPaymentModalOpen(true);
  };
  const handleSavePayment = async () => {
    if (guardandoEstatusRef.current) return;
    if (paymentInput === estatusOriginal.current.visible) { setIsPaymentModalOpen(false); return; }
    guardandoEstatusRef.current = true; setGuardandoEstatus(true);
    try {
      await guardarObservacionFinanciera(selectedPlan.id, selectedPaymentIndex, estatusOriginal.current.raw, paymentInput.trim() || 'PENDIENTE');
      setIsPaymentModalOpen(false); toast.success('Observación del pago guardada.');
    } finally { guardandoEstatusRef.current = false; setGuardandoEstatus(false); }
  };

  const openEditPlanModal = () => {
    setEditForm({ ...selectedPlan });
    setPeriodicidadAcademicaEdicion('');
    setCicloPropuestoEdicionId('');
    void cargarPeriodicidadAcademicaAlumno(selectedPlan.alumno_id).then(programa => {
      setPeriodicidadAcademicaEdicion(programa.tipoPeriodo);
      const ciclo = resolverCicloPlanPagoImportado(ciclos, selectedPlan.ciclo_escolar || '', programa.tipoPeriodo);
      setCicloPropuestoEdicionId(ciclo?.id || '');
    }).catch(() => {
      // La revisión del servidor seguirá comprobando el programa antes de aplicar.
    });
    
    const tipo = selectedPlan.tipo_plan || 'Cuatrimestral';
    const base = tipo === 'Cuatrimestral' ? 7 : tipo === 'Semestral' ? 9 : MAX_PAGOS_EDITABLES;
    setCustomMaxPayments(Math.max(base, ultimaPosicionOcupada(selectedPlan)));
    setIsEditPlanModalOpen(true);
  };

  const handleSavePlanStructure = async () => {
    if (guardandoPlan.current) return;
    guardandoPlan.current = true;
    setIsSavingPlan(true);
    try {
    if (editForm.tipo_plan !== selectedPlan.tipo_plan) {
      const periodoAnterior = tipoPeriodoPlanPago(selectedPlan.tipo_plan);
      const periodoNuevo = tipoPeriodoPlanPago(editForm.tipo_plan);
      if (periodoAnterior !== periodoNuevo) {
        toast.error('Para cambiar la periodicidad usa «Revisar asociación»: debe cambiar también el ID del ciclo.');
        return;
      }
      try {
        await validarAltaAcademica(selectedPlan.alumno_id || '',
          ciclos.find(ciclo => ciclo.id === selectedPlan.ciclo_id), editForm.tipo_plan || 'Cuatrimestral');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo validar el plan académico.');
        return;
      }
    }
    const indicesToFree = indicesRestablecidosPlan(selectedPlan, editForm);

    if (indicesToFree.length > 0) {
      if (await tieneVinculoExplicitoPlan(selectedPlan.id, indicesToFree)) {
        toast.error('Hay recibos vinculados a esos pagos. Revísalos antes de cambiar el estatus; el plan no se modificó.');
        return;
      }
      // Nunca desvincular detalles antes de saber si se podrá guardar el plan.
      // El índice no identifica por sí solo un plan entre ciclos del mismo alumno.
      const nombreCiclo = ciclos.find(ciclo => ciclo.id === selectedPlan.ciclo_id)?.nombre;
      const idsHomonomos = ciclos.filter(ciclo => ciclo.nombre === nombreCiclo).map(ciclo => ciclo.id);
      const { data: recibos, error: errorRecibos } = await supabase.from('recibos')
        .select('id').eq('alumno_id', selectedPlan.alumno_id)
        .in('ciclo_id', idsHomonomos.length ? idsHomonomos : [selectedPlan.ciclo_id]);
      if (errorRecibos) throw errorRecibos;
      if (recibos?.length) {
        const { data: detalles, error: errorDetalles } = await fetchAllSupabase(() => supabase.from('recibos_detalles')
          .select('id, vinculos:planes_pago_vinculos_recibo(plan_id, anulado_en)').in('recibo_id', recibos.map(recibo => recibo.id))
          .in('indice_concepto_plan', indicesToFree).order('id'));
        if (errorDetalles) throw errorDetalles;
        if (detalles?.some(detalle => referenciaHistoricaRequiereRevision(selectedPlan.id, detalle.vinculos || []))) {
          toast.error('Hay referencias históricas de recibos en esas posiciones sin identificar el plan. Revisa su conciliación antes de restablecer el estatus. El plan no se modificó.');
          return;
        }
      }
    }

    const formToSave = { ...editForm };
    for (let i = 1; i <= 18; i++) {
       const key = `estatus_${i}` as keyof PaymentPlan;
       if (typeof formToSave[key] === 'string' && (formToSave[key] as string).trim() === '') {
           (formToSave as any)[key] = 'PENDIENTE';
       }
    }

    if (formToSave.detalles && formToSave.detalles.length > 0) {
      formToSave.detalles = formToSave.detalles.map(d => ({
         ...d,
         estatus: (formToSave as any)[`estatus_${d.indice_concepto}`] || d.estatus,
         concepto: (formToSave as any)[`concepto_${d.indice_concepto}`] || d.concepto,
         costo_unitario: (formToSave as any)[`cantidad_${d.indice_concepto}`] || d.costo_unitario,
         fecha_limite: (formToSave as any)[`fecha_${d.indice_concepto}`] || d.fecha_limite
      }));
    }

    if (!await onSavePlan(formToSave as PaymentPlan)) return;
    setIsEditPlanModalOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el plan.');
    } finally {
      guardandoPlan.current = false;
      setIsSavingPlan(false);
    }
  };

  const Td = ({ children, className = "" }: { children?: React.ReactNode, className?: string }) => (
    <td className={`border border-black p-2 text-center text-sm ${className}`}>
      {children}
    </td>
  );

  const Th = ({ children, className = "" }: { children?: React.ReactNode, className?: string }) => (
    <th className={`border border-black p-2 text-center text-sm font-bold bg-gray-300 ${className}`}>
      {children}
    </th>
  );

  const renderPaymentRow = (index: number) => {
    const data = getConceptData(selectedPlan, index);
    if (!data) return null;
    
    const { concepto, fecha, cantidad } = data;
    const estatus = estatusVisiblePlanPago(data.estatus, cantidad, vinculosPorIndice[index] || []);
    const paid = isPaid(estatus);

    return (
      <tr key={index}>
        <Td className="bg-[#e6f2e6] font-semibold">{concepto}</Td>
        <Td>{formatDate(fecha)}</Td>
        <Td>${cantidad?.toLocaleString()}</Td>
        <Td>
          {paid ? (
            <div className="flex items-center justify-center gap-2 group">
              <span className="text-green-700 font-bold print:text-black">
                {estatus?.split(/(R-\d+)/).map((part, i) => {
                  if (part.match(/^R-\d+$/)) {
                    const folioStr = part.replace('R-', '');
                    return (
                      <button 
                        key={i} 
                        onClick={() => onViewReceipt?.(folioStr, selectedPlan.alumno_id!)}
                        className="text-blue-700 underline hover:text-blue-900 mx-1 print:no-underline print:text-black"
                        title="Ver Recibo"
                      >
                        {part}
                      </button>
                    );
                  }
                  return <span key={i}>{part}</span>;
                })}
              </span>
              <button
                onClick={() => openPaymentModal(index)}
                className="text-[#8e8e93] hover:text-blue-600 transition-colors print:hidden"
                title="Editar texto del estatus"
                data-html2canvas-ignore="true"
              >
                <Edit size={14} />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              {/* Mostrar estatus parcial si existe (abono con resta pendiente) */}
              {estatus && (
                <span className="text-amber-700 font-semibold text-xs text-center">
                  {estatus.split(/(R-\d+)/).map((part, i) => {
                    if (part.match(/^R-\d+$/)) {
                      const folioStr = part.replace('R-', '');
                      return (
                        <button
                          key={i}
                          onClick={() => onViewReceipt?.(folioStr, selectedPlan.alumno_id!)}
                          className="text-blue-700 underline hover:text-blue-900 mx-0.5 print:no-underline print:text-black"
                          title="Ver Recibo"
                        >
                          {part}
                        </button>
                      );
                    }
                    return <span key={i}>{part}</span>;
                  })}
                </span>
              )}
              {/* Botones de acción */}
              <div className="flex items-center justify-center gap-2 print:hidden" data-html2canvas-ignore="true">
                {onGoToPagos && puedeCobrar(currentUser.rol) && <button
                  onClick={() => onGoToPagos?.(selectedPlan.alumno_id!, index, selectedPlan.id)}
                  className="bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded text-xs font-bold flex items-center gap-1 transition-colors"
                  title="Generar recibo de ingresos"
                >
                  <DollarSign size={14} /> Cobrar
                </button>}
                <button
                  onClick={() => openPaymentModal(index)}
                  className="bg-[#eef2ff] text-[#8e8e93] hover:bg-gray-100 border border-[#e5e7eb] px-2 py-1 rounded transition-colors"
                  title="Edición manual de estatus"
                >
                  <Edit size={14} />
                </button>
              </div>
            </div>
          )}
        </Td>
      </tr>
    );
  };

  const studentData = getAlumnoData(selectedPlan);
  const planType = selectedPlan.tipo_plan || 'Cuatrimestral';
  // Modificado: Calcular los máximos pagos requeridos (dinámico hasta 18)
  const isExtendedPlan = planType === 'Titulación' || planType.includes('Especialidad');
  const baseMaxPayments = isExtendedPlan ? 18 : planType === 'Semestral' ? 9 : 7;
  
  // Encontrar el índice máximo poblado para la vista
  let maxPopulatedDisplay = 0;
  for (let i = 1; i <= 18; i++) {
    if (selectedPlan[`concepto_${i}` as keyof PaymentPlan] || selectedPlan[`cantidad_${i}` as keyof PaymentPlan]) {
      maxPopulatedDisplay = i;
    }
  }
  const maxPayments = Math.max(baseMaxPayments, maxPopulatedDisplay);
  const paymentIndices = Array.from({ length: maxPayments }, (_, i) => i + 1);

  // Pestañas dinámicas para estudiantes con múltiples planes
  const studentAllPlans = ordenarHistorialPlanes(planesConsulta.filter(p => p.alumno_id === selectedPlan.alumno_id), ciclos);

  return (
    <div className="planes-consulta" ref={consultaRef}>
      <BarraConsultaPlanesPago periodo={periodoConsulta} periodos={periodosFinancieros(ciclos, plans)}
        onPeriodo={p => solicitarSalida(() => setPeriodoConsulta(p))} planes={planesConsulta} alumnos={alumnos} ciclos={ciclos}
        busqueda={searchTerm} onBusqueda={setSearchTerm} onSeleccion={jumpToPlan}
        onBack={() => solicitarSalida(onBack)} textoVolver={origenComunicados ? 'Volver a Comunicados' : 'Volver al Inicio'}
        onFicha={onBackToFicha ? () => solicitarSalida(() => onBackToFicha(selectedPlan.alumno_id!)) : undefined}
        onRecibo={onBackToReceipt ? () => solicitarSalida(onBackToReceipt) : undefined}
        onNuevo={canManagePlans ? abrirAlta : undefined}
        onEditar={canEditPlan ? openEditPlanModal : undefined} onPdf={handleGeneratePDF} generando={isGeneratingPDF}/>
      <section className="planes-calendario" aria-label="Consulta del calendario de pagos">
        <CabeceraPlanesAlumno seleccionado={selectedPlan} planesAlumno={studentAllPlans} ciclos={ciclos}
          nombreAlumno={selectedPlan.nombre_alumno || alumnos.find(a => a.id === selectedPlan.alumno_id)?.nombre_completo || 'Alumno sin nombre'}
          indice={safeCurrentIndex} total={sortedActivePlans.length} anterior={prevPlan} siguiente={nextPlan} onSeleccion={jumpToPlan}/>
        <div className="planes-calendario-documento custom-scrollbar">
        {requiereRevisionAsociacion && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 print:hidden">
            <p>Asociación por revisar: este plan {selectedPlan.tipo_plan} está registrado en un ciclo {ciclos.find(c => c.id === selectedPlan.ciclo_id)?.tipo_periodo || 'de tipo desconocido'}.</p>
            {(currentUser.rol === 'ADMINISTRADOR' || currentUser.rol === 'COORDINADOR FINANCIERO')
              && <button type="button" onClick={() => { setCicloDestinoRevisionId(cicloSugeridoAsociacion!.id); setRevisandoAsociacion(true); }}
                className="rounded-lg bg-amber-900 px-3 py-2 text-xs font-bold text-white hover:bg-amber-800">
                Revisar asociación
              </button>}
          </div>
        )}
        <div
          ref={printRef}
          className="bg-white text-black shadow-none sm:shadow-xl sm:rounded-[8px] w-full max-w-[816px] min-w-[650px] mx-auto p-4 md:p-8 relative print:shadow-none print:border-none print:p-0 print:min-w-0"
        >

        <h1 className="text-2xl font-bold text-center mb-6 tracking-wide">
          CALENDARIOS DE PAGOS CICLO {selectedPlan.ciclo_escolar}
        </h1>

        <div className="w-full md:w-1/2 mb-8">
          <table className="w-full border-collapse border border-black bg-white">
            <tbody>
              <tr>
                <td className="border border-black p-1 text-sm font-bold bg-gray-300 w-1/3 text-center">FECHA/NO.PLAN:</td>
                <td className="border border-black p-1 text-sm text-center w-1/3">{formatDate(selectedPlan.fecha_plan)}</td>
                <td className="border border-black p-1 text-sm text-center w-1/3">{selectedPlan.no_plan_pagos}</td>
              </tr>
              <tr>
                <td className="border border-black p-1 text-sm font-bold bg-gray-300 text-center">BECA:</td>
                <td className="border border-black p-1 text-sm text-center">{selectedPlan.beca_porcentaje}</td>
                <td className="border border-black p-1 text-sm text-center">{selectedPlan.beca_tipo}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 className="text-lg font-bold text-center mb-2 uppercase">PLAN {planType} {selectedPlan.observaciones && selectedPlan.observaciones.length > 0 && ['Cuatrimestral', 'Semestral'].includes(planType) ? '(INTEGRAL)' : ''}</h2>

        <div className="flex flex-col md:flex-row gap-6">
          <div className="flex-grow">
            <table className="w-full border-collapse border border-black bg-white">
              <thead>
                <tr>
                  <Th className="w-1/4">NUMERO DE PAGOS</Th>
                  <Th className="w-1/4">FECHA</Th>
                  <Th className="w-1/4">CANTIDAD</Th>
                  <Th className="w-1/4">ESTATUS DEL PAGO<br />(NO. DE RECIBO)</Th>
                </tr>
              </thead>
              <tbody>
                {selectedPlan.detalles && selectedPlan.detalles.length > 0
                  ? selectedPlan.detalles.slice().sort((a, b) => a.indice_concepto - b.indice_concepto).map(d => renderPaymentRow(d.indice_concepto))
                  : paymentIndices.map(i => renderPaymentRow(i))
                }
                <tr key="filler-1">
                  <Td className="bg-gray-100"><div className="h-6 w-full bg-gray-200 rounded-full"></div></Td>
                  <Td></Td><Td></Td><Td></Td>
                </tr>
                <tr key="filler-2">
                  <Td className="bg-gray-100"><div className="h-6 w-full bg-gray-200 rounded-full"></div></Td>
                  <Td></Td><Td></Td><Td></Td>
                </tr>
              </tbody>
            </table>

            <div className="mt-4 border border-black bg-white p-2 text-[10px] leading-tight text-justify">
              ESTE PLAN CUENTA CON 5 DÍAS NATURALES POSTERIORES A LA FECHA DE VENCIMIENTO DE CADA PAGO PARA REALIZAR ESTE, DE LO CONTRARIO, A PARTIR DEL DÍA 6 AUMENTARÁ UN 10% POR MORA (EN CASO DE CONTAR CON BECA, EL RECARGO SE APLICA SOBRE EL MONTO SIN ELLA). EN CASO DE ESTAR BECADO TAMBIÉN SE PERDERÁ EL PORCENTAJE DE BECA ASIGNADO, POR FALTA AL REGLAMENTO INTERNO INSTITUCIONAL, DONDE INDICA QUE UNO DE LOS REQUISITOS PARA CONSERVAR UNA BECA ES ESTAR AL CORRIENTE EN PAGOS.
            </div>

            {selectedPlan.observaciones && selectedPlan.observaciones.length > 0 && ['Cuatrimestral', 'Semestral'].includes(selectedPlan.tipo_plan || 'Cuatrimestral') && (
              <div className="mt-4 border border-black bg-white p-2 leading-tight text-justify overflow-hidden">
                {appConfig?.plantilla_observaciones_plan ? (
                  <div 
                    className="text-[10px] [&>p]:m-0 [&_strong]:font-bold [&_b]:font-bold [&_em]:italic [&_i]:italic [&_u]:underline [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:text-base [&_h2]:font-bold [&_h3]:text-[12px] [&_h3]:font-bold [&_h4]:text-[11px] [&_h4]:font-bold [&_.ql-align-center]:text-center [&_.ql-align-right]:text-right [&_.ql-align-justify]:text-justify [&_.ql-size-small]:text-[8px] [&_.ql-size-large]:text-[14px] [&_.ql-size-huge]:text-[18px]"
                    style={{ wordBreak: 'break-word', overflowWrap: 'break-word' }}
                    dangerouslySetInnerHTML={{ 
                      __html: appConfig.plantilla_observaciones_plan
                        .replace(/&nbsp;/g, ' ')
                        .replace('{{observaciones}}', selectedPlan.observaciones.join(', ').toUpperCase()) 
                    }}
                  />
                ) : (
                  <div className="text-[10px] font-bold">
                    EL PRESENTE PLAN DE PAGOS, ADEMÁS DE LAS PARCIALIDADES POR CUATRIMESTRE/SEMESTRE, INCLUYE EL PAGO PARCIAL DE LO SIGUIENTE, LO CUAL SE ACABARÁ DE CUBRIR EL ÚLTIMO CICLO ESCOLAR DE LA CARRERA: {selectedPlan.observaciones.join(', ').toUpperCase()}
                  </div>
                )}
              </div>
            )}

            <div className="mt-6">
              <table className="w-full border-collapse border border-black bg-white">
                <tbody>
                  <tr>
                    <td className="border border-black p-2 text-sm font-bold bg-gray-300 w-1/3 text-center">PLAN SELECCIONADO</td>
                    <td className="border border-black p-2 text-sm text-center w-2/3 uppercase">PLAN {planType} {selectedPlan.observaciones && selectedPlan.observaciones.length > 0 && ['Cuatrimestral', 'Semestral'].includes(planType) ? '(INTEGRAL)' : ''}</td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 text-sm font-bold bg-gray-300 text-center">LICENCIATURA:</td>
                    <td className="border border-black p-2 text-sm text-center">{toTitleCase(studentData.licenciatura)}</td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 text-sm font-bold bg-gray-300 text-center">GRADO Y TURNO:</td>
                    <td className="border border-black p-2 text-sm text-center">{studentData.grado_turno}</td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 text-sm font-bold bg-gray-300 text-center">NOMBRE COMPLETO Y<br />FIRMA:</td>
                    <td className="border border-black p-2 text-sm text-center">
                      <select
                        className="w-full bg-transparent outline-none text-center text-blue-600 font-semibold appearance-none cursor-pointer print:text-black"
                        value={selectedPlan.id}
                        aria-label="Plan mostrado en el documento"
                        onChange={handleStudentChange}
                      >
                        {planesConsulta.map(p => (
                          <option key={p.id} value={p.id}>{getAlumnoName(p)} · {p.ciclo_escolar} · {ciclos.find(ciclo => ciclo.id === p.ciclo_id)?.tipo_periodo || 'sin ciclo'}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

          </div>
        </div>

        </div>
        </div>
      </section>

      {isPaymentModalOpen && paymentModalTab === 'manual' && <ModalConfirmacion isOpen type="info" title="Observación del pago / número de recibo" busy={guardandoEstatus}
        confirmText="Guardar observación" onConfirm={handleSavePayment} onCancel={() => solicitarSalida(() => setIsPaymentModalOpen(false))}
        message={<div className="space-y-3 text-left text-gray-800 dark:text-gray-200">
          <p className="font-semibold">{describirPlan(selectedPlan, ciclos)}</p>
          <p>{getConceptData(selectedPlan, selectedPaymentIndex)?.concepto} · {selectedPlan.nombre_alumno}</p>
          <label className="block text-sm font-semibold">Observación editable<textarea value={paymentInput} onChange={e => setPaymentInput(e.target.value)} disabled={guardandoEstatus} maxLength={2000} className="mt-1 min-h-24 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100" /></label>
          <p className="text-xs">Escribir un folio R- conserva su enlace. Este texto no crea ni elimina vínculos ni cambia el monedero.</p>
          <button type="button" disabled={guardandoEstatus} className="text-blue-700 underline dark:text-blue-300" onClick={() => solicitarSalida(() => setPaymentModalTab('vincular'))}>Vincular un recibo con este concepto</button>
        </div>} />}
      {isPaymentModalOpen && paymentModalTab === 'vincular' && <ModalVinculacionFinanciera plan={selectedPlan} indice={selectedPaymentIndex}
        onClose={() => setIsPaymentModalOpen(false)} onManual={() => setPaymentModalTab('manual')}
        onApplied={() => setRevisionVinculos(v => v+1)} />}

      {isEditPlanModalOpen && (
        <DialogoFormularioPlanPago titulo="Editar plan de pagos" subtitulo={toTitleCase(selectedPlan.nombre_alumno)}
          total={totalPagosProgramados(editForm)} guardando={isSavingPlan} textoGuardar="Guardar cambios"
          onCerrar={() => solicitarSalida(() => setIsEditPlanModalOpen(false))}
          onGuardar={handleSavePlanStructure}
          onEliminar={canDeletePlan ? () => setDeleteConfirmPlanId(editForm.id!) : undefined}>
          <DatosFormularioPlanPago {...datosFormulario} plan={editForm} editarFecha
            onCambio={cambio => setEditForm(prev => ({ ...prev, ...cambio }))}
            onTipo={tipo => {
              setEditForm(prev => ({ ...prev, tipo_plan: tipo }));
              const base = tipo === 'Cuatrimestral' ? 7 : tipo === 'Semestral' ? 9 : MAX_PAGOS_EDITABLES;
              setCustomMaxPayments(prev => Math.max(prev, base));
            }} />
          {editForm.tipo_plan === 'Especialidad Completa' &&
            <EspecialidadDesgloseTable form={editForm} setForm={setEditForm} />}
          <PagosProgramadosPlan plan={editForm} conceptos={CONCEPTOS_CATALOGO} filas={customMaxPayments}
            onCambio={cambio => setEditForm(prev => ({ ...prev, ...cambio }))}
            onAgregar={() => setCustomMaxPayments(prev => Math.min(MAX_PAGOS_EDITABLES, prev + 1))} />
          {(currentUser.rol === 'ADMINISTRADOR' || currentUser.rol === 'COORDINADOR FINANCIERO') &&
            <section className="plan-pago-seccion bg-[var(--ui-suave)]" aria-labelledby="asociacion-ciclo-edicion">
              <h3 id="asociacion-ciclo-edicion" className="ui-seccion">Asociación con el ciclo escolar</h3>
              <p className="ui-texto-secundario text-sm">
                Registrado: {ciclos.find(ciclo => ciclo.id === selectedPlan.ciclo_id)?.nombre || selectedPlan.ciclo_escolar} · {ciclos.find(ciclo => ciclo.id === selectedPlan.ciclo_id)?.tipo_periodo || 'sin tipo'}{periodicidadAcademicaEdicion ? ` · Plan académico: ${periodicidadAcademicaEdicion}` : ''}
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="plan-pago-campo w-full sm:max-w-xs">
                  <label htmlFor="ciclo-propuesto-edicion">Ciclo correcto propuesto</label>
                  <SelectorBusqueda id="ciclo-propuesto-edicion" value={cicloPropuestoEdicionId} onChange={setCicloPropuestoEdicionId}
                    etiqueta="Ciclo correcto propuesto" placeholder="Selecciona el ciclo exacto"
                    opciones={[{ value: '', label: 'Selecciona el ciclo exacto' }, ...[...ciclos]
                      .sort((a, b) => b.nombre.localeCompare(a.nombre, 'es-MX', { numeric: true }) || (a.tipo_periodo || '').localeCompare(b.tipo_periodo || '', 'es-MX'))
                      .map(ciclo => ({ value: ciclo.id, label: `${ciclo.nombre} · ${ciclo.tipo_periodo}` }))]} />
                </div>
                <button type="button" disabled={!cicloPropuestoEdicionId || cicloPropuestoEdicionId === selectedPlan.ciclo_id}
                  onClick={() => solicitarSalida(() => {
                    setCicloDestinoRevisionId(cicloPropuestoEdicionId);
                    setIsEditPlanModalOpen(false);
                    setRevisandoAsociacion(true);
                  })} className="ui-boton ui-boton-secundario">
                  Revisar cambio de asociación
                </button>
              </div>
              <p className="ui-texto-secundario text-sm">Confirma la asociación en la revisión del ciclo.</p>
            </section>}
        </DialogoFormularioPlanPago>
      )}

      {/* Delete Plan Confirmation Modal */}
      <ModalConfirmacion isOpen={Boolean(deleteConfirmPlanId)} title="Eliminar plan de pagos"
        message="Se eliminará este plan y sus referencias. Esta acción no se puede deshacer. Los recibos conservarán sus reglas de protección en el servidor."
        type="danger" confirmText="Eliminar plan" busy={eliminandoPlan}
        onCancel={() => { if (!eliminandoPlan) setDeleteConfirmPlanId(null); }}
        onConfirm={async () => {
                    try {
                      if (eliminandoPlan) return;
                      setEliminandoPlan(true);
                      const { data: eliminados, error } = await supabase.from('planes_pago').delete().eq('id', deleteConfirmPlanId).select('id');
                      if (error) throw new Error(error.code === '23503'
                        ? 'El plan tiene registros vinculados. Revisa sus recibos y asociaciones antes de eliminarlo.' : error.message);
                      if (!eliminados?.some(fila => fila.id === deleteConfirmPlanId)) throw new Error('El servidor no confirmó la eliminación. Revisa tus permisos y actualiza la consulta.');
                      if (onDeletePlan) {
                        onDeletePlan(deleteConfirmPlanId);
                      }
                      
                      // Seleccionar el otro plan del alumno o el primer plan general
                      const otherPlan = plans.find(p => p.alumno_id === editForm.alumno_id && p.id !== deleteConfirmPlanId);
                      if (otherPlan) {
                        setSelectedPlanId(otherPlan.id);
                      } else {
                        const fallbackPlan = plans.find(p => p.id !== deleteConfirmPlanId);
                        setSelectedPlanId(fallbackPlan ? fallbackPlan.id : '');
                      }
                      
                      setIsEditPlanModalOpen(false);
                      setDeleteConfirmPlanId(null);
                      toast.success('Plan de pagos eliminado.');
                    } catch (error) {
                      console.error('Error al eliminar:', error);
                      throw (error instanceof Error ? error : new Error('No se pudo eliminar el plan.'));
                    } finally { setEliminandoPlan(false); }
        }} />

      {dialogoAlta}

      {/* --- HIDDEN COTIZACIÓN PARA IMPRESIÓN PDF --- */}
      <div className="fixed top-[-10000px] left-[-10000px]">
        <div ref={cotizacionRef} className="bg-white text-black w-[816px] min-h-[1056px] p-12 relative flex flex-col">
          <div className="text-center mb-10 border-b-2 border-indigo-900 pb-6">
            <h1 className="text-3xl font-black tracking-widest text-indigo-900 mb-2">COTIZACIÓN DE SERVICIOS</h1>
            <h2 className="text-xl font-semibold text-[#45515e]">{selectedPlan?.licenciatura || selectedPlan?.tipo_plan}</h2>
            <p className="text-[#8e8e93] mt-2 uppercase">Alumno: <span className="font-bold text-[#222222]">{toTitleCase(selectedPlan?.nombre_alumno)}</span></p>
          </div>

          <table className="w-full text-left border-collapse mb-10">
            <thead>
              <tr className="bg-indigo-900 text-white text-sm uppercase tracking-wider">
                <th className="p-3 border border-indigo-900">Cant.</th>
                <th className="p-3 border border-indigo-900">Concepto</th>
                <th className="p-3 border border-indigo-900 text-right">Unitario</th>
                <th className="p-3 border border-indigo-900 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="text-[#222222] bg-white">
              {(Array.isArray(selectedPlan?.desglose_conceptos) ? selectedPlan.desglose_conceptos : 
                 (typeof selectedPlan?.desglose_conceptos === 'string' && selectedPlan.desglose_conceptos.trim().startsWith('[') 
                 ? JSON.parse(selectedPlan.desglose_conceptos) : [])
              ).map((item: any, idx: number) => (
                <tr key={idx} className="border-b border-[#e5e7eb]">
                  <td className="p-3 font-medium text-center">{item?.cantidad || 0}</td>
                  <td className="p-3">{item?.concepto || ''}</td>
                  <td className="p-3 text-right">${Number(item?.costo_unitario || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
                  <td className="p-3 text-right font-bold">${Number(item?.costo_total || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end flex-grow">
            <div className="w-1/2 bg-[#f2f3f5] p-6 rounded-[8px] border border-[#e5e7eb] h-fit">
              <div className="flex justify-between mb-3 border-b border-[#e5e7eb] pb-2">
                <span className="font-semibold text-[#45515e]">Subtotal Bruto:</span>
                <span className="font-bold">${Number(selectedPlan?.desglose_total_bruto || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
              </div>
              <div className="flex justify-between mb-3 border-b border-[#e5e7eb] pb-2 text-[#1456f0]">
                <span className="font-semibold">Descuento ({selectedPlan?.desglose_descuento_porcentaje || 0}%):</span>
                <span className="font-bold">-${Number(selectedPlan?.desglose_descuento_monto || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
              </div>
              <div className="flex justify-between text-xl text-indigo-900">
                <span className="font-black">TOTAL NETO:</span>
                <span className="font-black">${Number(selectedPlan?.desglose_total_neto || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</span>
              </div>
            </div>
          </div>
          
          <div className="mt-8 text-center text-[#8e8e93] text-xs border-t border-[#f2f3f5] pt-4 pb-4 w-full">
             Documento anexo generado automáticamente mediante el Sistema de Pagos Universitario - {new Date().toLocaleDateString('es-MX')}
          </div>
        </div>
      </div>
    </div>
  );
}
