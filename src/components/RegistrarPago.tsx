import { useProteccionCaptura } from '../app/ProteccionCaptura';
import toast from 'react-hot-toast';
import { useState, useMemo, useEffect, useRef } from 'react';
import { Save, Plus, Trash2, AlertCircle, Info, FileDown, Loader2 } from 'lucide-react';
import type { CatalogoItem } from '../types';
import { catalogosService } from '../services/catalogosService';
import { useAppStore } from '../store/useAppStore';
import { ReciboPlantillaPDF } from './ReciboPlantillaPDF';
import { printElement, descargarReciboPdf } from '../lib/printUtils';
import { toTitleCase } from '../utils';

import { useRegistrarPagoLogic } from '../hooks/useRegistrarPagoLogic';
import { useCicloModulo } from '../hooks/useCicloModulo';
import ConfirmacionCicloRecibo from './recibos/ConfirmacionCicloRecibo';
import ContextoCicloRecibo from './recibos/ContextoCicloRecibo';
import BuscadorRecibo from './recibos/BuscadorRecibo';
import ModalConfirmacion from './ui/ModalConfirmacion';
import './recibos/recibosUI.css';

interface Props {
  initialAlumnoId?: string;
  initialConceptIndex?: number;
  initialPlanId?: string;
}

const ETIQUETA = 'block text-sm font-semibold';
const monedaRecibo = (monto: number) => '$' + monto.toFixed(2);
const BANCOS = ['BBVA 1', 'BBVA 2', 'MIFEL', 'BANORTE', 'NO APLICA'];
const FORMAS_PAGO = ['Depósito Bancario', 'Transferencia bancaria', 'Tarjeta de Débito', 'Tarjeta de Crédito', 'Efectivo'];

export default function RegistrarPago({ initialAlumnoId, initialConceptIndex, initialPlanId }: Props) {
  const { alumnos, ciclos, activeCicloId: cicloGlobalId, catalogos, catalogoItems, appConfig, currentUser, setCatalogoItems } = useAppStore();
  const [activeCicloId, setCicloModuloId] = useCicloModulo('registrar-pago', ciclos, cicloGlobalId, currentUser?.id);
  const [cicloPendienteId, setCicloPendienteId] = useState<string | null>(null);
  const [generandoPDF, setGenerandoPDF] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const contextoRef = useRef<HTMLDivElement>(null);
  const confirmacionRef = useRef<HTMLInputElement>(null);
  const [showAddConceptoModal, setShowAddConceptoModal] = useState(false);
  const [newConceptoName, setNewConceptoName] = useState('');
  const [addConceptoRowId, setAddConceptoRowId] = useState<string>('');

  const {
    alumnoSeleccionado, setAlumnoSeleccionado,
    fechaPago, setFechaPago,
    formaPago, setFormaPago,
    banco, setBanco,
    usarMonedero, setUsarMonedero,
    requiereFactura, setRequiereFactura,
    filas, setFilas,
    guardando,
    mensaje,
    reciboGuardado,
    alumnoData,
    contextoCiclo,
    pupilPlans,
    opcionesConceptos,
    totales,
    fechaRecibo,
    cicloConfirmado,
    agregarFila,
    eliminarFila,
    selectConcepto,
    updateFila,
    guardar,
    confirmarCiclo,
    handleCerrarModal
  } = useRegistrarPagoLogic(initialAlumnoId, initialConceptIndex, initialPlanId, activeCicloId);
  useProteccionCaptura(!reciboGuardado && filas.some(fila => Boolean(fila.concepto.trim()) || Number(fila.costo_unitario) > 0), guardando);
  const activeCiclo = contextoCiclo.ciclo || ciclos.find(ciclo => ciclo.id === activeCicloId);
  const desdePlan = Boolean(initialPlanId || (contextoCiclo.plan && !contextoCiclo.error));
  const cicloPorConfirmar = desdePlan || contextoCiclo.error ? undefined : contextoCiclo.ciclo;
  const errorConfirmacion = mensaje?.campo === 'confirmacionCiclo' ? mensaje.texto : undefined;

  const cambiarCiclo = (id: string) => {
    if (!id || id === activeCicloId || desdePlan || guardando || reciboGuardado) return;
    if (filas.some(fila => fila.plan_id || fila.indice_concepto_plan !== null)) {
      setCicloPendienteId(id);
      return;
    }
    setCicloModuloId(id);
  };

  const opcionesAlumnos = useMemo(() => alumnos.map(alumno => ({
    value: alumno.id,
    label: toTitleCase(alumno.nombre_completo),
    estado: alumno.estatus === 'EGRESADO TITULADO' ? 'TITULADO' : alumno.estatus === 'ACTIVO' ? undefined : alumno.estatus,
  })).sort((a, b) => a.label.localeCompare(b.label, 'es-MX', { numeric: true })), [alumnos]);
  const saldoDisponible = alumnoData?.saldo_a_favor || 0;
  const monedero = usarMonedero ? Math.min(saldoDisponible, totales) : 0;
  const totalCaja = totales - monedero;

  useEffect(() => {
    if (mensaje?.tipo === 'error') {
      if (mensaje.campo === 'confirmacionCiclo') confirmacionRef.current?.focus();
      else errorRef.current?.focus();
    }
  }, [mensaje]);

  const guardarConcepto = async () => {
    const nombre = newConceptoName.trim();
    if (!nombre) return;
    const nuevo: CatalogoItem = { id: crypto.randomUUID(), tipo: 'concepto', valor: nombre, orden: 999, activo: true };
    const respuesta = await catalogosService.saveCatalogoItem(nuevo);
    if (!respuesta.success) throw new Error(respuesta.error?.message || 'No se pudo guardar el concepto.');
    setCatalogoItems([...catalogoItems.filter(item => item.id !== nuevo.id), nuevo]);
    selectConcepto(addConceptoRowId, 'CAT_' + nombre);
    setShowAddConceptoModal(false);
  };

  const isAdmin = currentUser?.rol === 'ADMINISTRADOR';

  const handleImprimir = () => {
    if (!printRef.current) return;
    printElement(printRef.current);
  };

  const handleDescargarPDF = async () => {
    if (!printRef.current) return;
    setGenerandoPDF(true);
    try {
      const folio = reciboGuardado?.recibo.folio ?? 'recibo';
      const alumnoNombre = reciboGuardado?.alumno?.nombre_completo?.replace(/\s+/g, '_') ?? 'alumno';
      await descargarReciboPdf(printRef.current, `Recibo_R-${folio}_${alumnoNombre}.pdf`);
    } catch (err) {
      console.error('Error generando PDF:', err);
      toast.error('No se pudo generar el PDF del recibo.');
    } finally {
      setGenerandoPDF(false);
    }
  };

  return (
    <div className="captura-recibo min-w-0 space-y-5 bg-white p-3 text-[var(--ui-texto)] sm:p-5 lg:p-8 lg:pb-5 dark:bg-gray-800">
      <ContextoCicloRecibo ref={contextoRef} ciclos={ciclos} cicloId={desdePlan ? activeCiclo?.id || '' : activeCicloId}
        desdePlan={desdePlan} referenciaPlan={contextoCiclo.plan?.no_plan_pagos || contextoCiclo.plan?.tipo_plan || undefined}
        error={contextoCiclo.error}
        disabled={guardando || Boolean(reciboGuardado)} onChange={cambiarCiclo} />
      {mensaje?.tipo === 'error' && !errorConfirmacion && (
        <div role="alert" tabIndex={-1} ref={errorRef} className="ui-estado-error flex items-start gap-3 rounded-xl p-4 text-sm font-semibold">
          <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
          {mensaje.texto}
        </div>
      )}

      {/* Banner: sin plan activo */}
      {alumnoSeleccionado && pupilPlans.length === 0 && (
        <div className="ui-estado-info flex items-start gap-3 rounded-xl p-3 text-sm">
          <Info size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong>Sin plan en el ciclo elegido.</strong> Este alumno no tiene plan de pagos registrado para <em>{activeCiclo?.nombre || 'este ciclo'} · {activeCiclo?.tipo_periodo || ''}</em>. El recibo se guardará suelto (no afectará ningún plan).
          </span>
        </div>
      )}

      {/* Banner: múltiples planes detectados (informativo si no está bloqueado por initialPlanId) */}
      {alumnoSeleccionado && pupilPlans.length > 1 && !initialPlanId && (
        <div className="ui-estado-info flex items-start gap-3 rounded-xl p-3 text-sm">
          <Info size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong>Múltiples planes detectados.</strong> Este alumno tiene {pupilPlans.length} planes activos en este ciclo escolar. Se han agregado todos los conceptos al catálogo de búsqueda. <em>Nota: Haz recibos separados si vas a pagar conceptos de diferentes planes.</em>
          </span>
        </div>
      )}

      <section className="recibo-papel relative rounded-lg border border-slate-800 bg-white text-slate-900 shadow-sm" aria-labelledby="recibo-datos-titulo">
        <header className="recibo-papel-encabezado border-b border-slate-800">
          <h2 id="recibo-datos-titulo" className="flex items-center justify-center bg-[#f2f3f5] px-4 py-4 text-center text-lg font-extrabold tracking-wide uppercase sm:text-2xl">
            Centro Universitario Oriente de México
          </h2>
          <dl className="recibo-papel-meta">
            <dt>N.º de folio</dt><dd className="text-lg font-bold text-red-700">{reciboGuardado?.recibo.folio ?? '---'}</dd>
            <dt>Fecha</dt><dd className="font-semibold">{fechaRecibo}</dd>
          </dl>
        </header>

        <div className="recibo-papel-identidad">
          <label className="recibo-papel-etiqueta" htmlFor="recibo-alumno">Recibimos de</label>
          <div className="min-w-0 p-1.5 sm:col-span-6">
            <BuscadorRecibo id="recibo-alumno" etiqueta="Recibimos de" placeholder="Buscar alumno por nombre…"
              valor={alumnoSeleccionado} textoSeleccionado={alumnoData ? toTitleCase(alumnoData.nombre_completo) : ''}
              opciones={opcionesAlumnos} limite={50} mostrarLupa
              disabled={Boolean(initialPlanId) || guardando} onChange={setAlumnoSeleccionado} />
          </div>
          <label className="recibo-papel-etiqueta" htmlFor="recibo-fecha-pago">Fecha de pago</label>
          <div className="min-w-0 p-1.5 sm:col-span-2">
            <input type="date" id="recibo-fecha-pago" className="ui-campo w-full bg-blue-50" value={fechaPago}
              onChange={e => setFechaPago(e.target.value)} disabled={guardando} />
          </div>
          <p className="recibo-papel-etiqueta">Alumno (a) del</p>
          <p className="recibo-papel-valor sm:col-span-4">{alumnoData?.grado_actual}</p>
          <p className="recibo-papel-etiqueta">De la licenciatura o especialidad en</p>
          <p className="recibo-papel-valor sm:col-span-4">{alumnoData?.licenciatura}</p>
          <p className="recibo-papel-etiqueta">Turno</p>
          <p className="recibo-papel-valor sm:col-span-10">{alumnoData?.turno}</p>
        </div>

        <section aria-label="Conceptos del cobro">
          <div className="recibo-papel-conceptos recibo-papel-columnas" aria-hidden="true">
            <span>Cantidad</span><span>Concepto</span><span>Costo unit.</span><span>Total</span>
            <span><Trash2 size={15} /></span>
          </div>
          {filas.map((fila, i) => {
            const elegido = fila.plan_id
              ? opcionesConceptos.find(opcion => opcion.planId === fila.plan_id && opcion.index === fila.indice_concepto_plan)?.value
              : fila.concepto ? 'CAT_' + fila.concepto : '';
            const idConcepto = 'recibo-concepto-' + i;
            const idCantidad = 'recibo-cantidad-' + i;
            const idCosto = 'recibo-costo-' + i;
            return (
              <div key={fila.localId} className="recibo-papel-conceptos recibo-papel-fila" role="group" aria-label={'Concepto ' + (i + 1)}>
                <div className="recibo-papel-concepto">
                  <label htmlFor={idConcepto} className="recibo-papel-etiqueta-movil">Concepto {i + 1}</label>
                  <div className="flex min-w-0 items-center gap-1">
                    <div className="min-w-0 flex-1">
                      <BuscadorRecibo id={idConcepto} etiqueta={'Concepto ' + (i + 1)}
                        placeholder="Buscar concepto…" valor={elegido ?? ''} textoSeleccionado={fila.concepto}
                        opciones={opcionesConceptos} limite={30} disabled={guardando}
                        onChange={valor => selectConcepto(fila.localId, valor)} />
                    </div>
                    {isAdmin && (
                      <button type="button" aria-label="Nuevo concepto del catálogo" title="Nuevo concepto del catálogo"
                        className="ui-boton ui-boton-secundario shrink-0 !min-h-8 !p-1.5 !text-blue-700"
                        disabled={guardando}
                        onClick={() => { setAddConceptoRowId(fila.localId); setNewConceptoName(''); setShowAddConceptoModal(true); }}>
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="recibo-papel-cantidad">
                  <label htmlFor={idCantidad} className="recibo-papel-etiqueta-movil">Cantidad<span className="sr-only"> del concepto {i + 1}</span></label>
                  <input type="number" id={idCantidad} className="ui-campo w-full text-center tabular-nums" min="1"
                    value={fila.cantidad} disabled={guardando}
                    onChange={e => updateFila(fila.localId, 'cantidad', e.target.value ? parseInt(e.target.value) : '')} />
                </div>
                <div className="recibo-papel-costo">
                  <label htmlFor={idCosto} className="recibo-papel-etiqueta-movil">Costo unitario<span className="sr-only"> del concepto {i + 1}</span></label>
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="text-sm text-slate-600" aria-hidden="true">$</span>
                    <input type="number" id={idCosto} className="ui-campo w-full tabular-nums" min="0" step="0.01"
                      value={fila.costo_unitario} disabled={guardando}
                      onChange={e => updateFila(fila.localId, 'costo_unitario', e.target.value ? parseFloat(e.target.value) : '')} />
                  </div>
                </div>
                <div className="recibo-papel-importe text-right text-sm font-semibold tabular-nums">
                  <span className="recibo-papel-etiqueta-movil">Total</span>
                  <span>{monedaRecibo((Number(fila.cantidad) || 0) * (Number(fila.costo_unitario) || 0))}</span>
                </div>
                <div className="recibo-papel-quitar flex justify-center">
                  <button type="button" onClick={() => eliminarFila(fila.localId)}
                    className="ui-boton ui-boton-discreto !min-h-8 !p-1.5 !text-red-700 disabled:!text-red-300"
                    aria-label={'Quitar concepto ' + (i + 1)} title="Quitar concepto" disabled={guardando || filas.length === 1}>
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
          <button type="button" onClick={agregarFila} disabled={guardando}
            className="ui-boton ui-boton-discreto w-full !min-h-9 !rounded-none border-b border-slate-800 bg-indigo-50 !text-blue-700 hover:!bg-indigo-100">
            <Plus size={16} aria-hidden="true" /> Agregar fila
          </button>
        </section>

        <div className="recibo-papel-pie">
          <div className="recibo-papel-firma">Firma cajero</div>
          <div className="min-w-0">
            <div className="recibo-papel-dato">
              <span className="recibo-papel-etiqueta">Subtotal</span>
              <span className="recibo-papel-total bg-[#f2f3f5]">{monedaRecibo(totales)}</span>
            </div>
            {saldoDisponible > 0 && <label className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-2">
                <input type="checkbox" className="size-4 shrink-0 accent-blue-700" checked={usarMonedero}
                  onChange={e => setUsarMonedero(e.target.checked)} disabled={guardando} />
                Usar monedero ({monedaRecibo(saldoDisponible)} disponible)
              </span>
              {monedero > 0 && <span>−{monedaRecibo(monedero)}</span>}
            </label>}
            <div className="recibo-papel-dato bg-emerald-50 text-emerald-950">
              <span className="recibo-papel-etiqueta !bg-emerald-100">Total a pagar</span>
              <span className="recibo-papel-total text-xl font-extrabold text-emerald-800" aria-live="polite">{monedaRecibo(totalCaja)}</span>
            </div>
            <div className="recibo-papel-dato">
              <label className="recibo-papel-etiqueta" htmlFor="recibo-forma">Forma de pago</label>
              <div className="min-w-0 p-1.5">
                <select id="recibo-forma" className="ui-campo recibo-selector-nativo w-full" value={formaPago}
                  onChange={e => setFormaPago(e.target.value)} disabled={guardando || totalCaja === 0}>
                  {FORMAS_PAGO.map(forma => <option key={forma} value={forma}>{forma}</option>)}
                </select>
              </div>
            </div>
            <div className="recibo-papel-dato">
              <label className="recibo-papel-etiqueta" htmlFor="recibo-banco">Banco</label>
              <div className="min-w-0 p-1.5">
                <select id="recibo-banco" className="ui-campo recibo-selector-nativo w-full" value={banco} onChange={e => setBanco(e.target.value)}
                  disabled={guardando || formaPago === 'Efectivo' || totalCaja === 0}>
                  {BANCOS.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
                </select>
              </div>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 bg-[#f2f3f5] px-4 py-2">
              <span className="text-xs font-bold">
                <span className="uppercase">¿Requiere factura?</span>
                <span className="block font-medium text-slate-600">Marcar para el área de Contabilidad</span>
              </span>
              <input type="checkbox" className="peer sr-only" checked={requiereFactura}
                onChange={e => setRequiereFactura(e.target.checked)} disabled={guardando} />
              <span aria-hidden="true" className="relative h-5 w-10 shrink-0 rounded-full bg-slate-400 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white peer-checked:bg-amber-700 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 peer-disabled:opacity-60" />
            </label>
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-end">
        {cicloPorConfirmar && <ConfirmacionCicloRecibo ref={confirmacionRef} ciclo={cicloPorConfirmar}
          confirmado={cicloConfirmado} error={errorConfirmacion} disabled={guardando || Boolean(reciboGuardado)}
          onConfirmar={confirmarCiclo}
          onCambiar={() => contextoRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.focus()} />}
        <button type="button" onClick={guardar} disabled={guardando || Boolean(reciboGuardado)}
          className="ui-boton self-end sm:self-start !rounded-xl !px-8 !py-3 !font-bold bg-emerald-700 text-white hover:bg-emerald-800">
          {guardando ? 'Guardando…' : <><Save size={18} aria-hidden="true" /> Guardar recibo</>}
        </button>
      </footer>

      {reciboGuardado && <ModalConfirmacion isOpen wide type="info"
        title={'Recibo R-' + reciboGuardado.recibo.folio + ' guardado'}
        onCancel={handleCerrarModal} cancelText="Nuevo pago"
        onConfirm={handleImprimir} confirmText="Imprimir" busy={generandoPDF}
        message={<div className="min-w-0 space-y-3">
          <p>El pago quedó registrado. Puedes descargar o imprimir el comprobante.</p>
          <button type="button" className="ui-boton ui-boton-secundario" onClick={handleDescargarPDF} disabled={generandoPDF}>
            {generandoPDF ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <FileDown size={16} aria-hidden="true" />}
            {generandoPDF ? 'Generando…' : 'Descargar PDF'}
          </button>
          <details className="rounded-lg border border-[var(--ui-borde)] text-left">
            <summary className="cursor-pointer p-3 font-semibold">Vista previa del comprobante</summary>
            <div className="max-h-[45dvh] overflow-auto border-t border-[var(--ui-borde)] bg-[var(--ui-suave)]" role="region" aria-label="Vista previa del recibo" tabIndex={0}>
              <ReciboPlantillaPDF ref={printRef}
                recibo={reciboGuardado.recibo} detalles={reciboGuardado.detalles} alumno={reciboGuardado.alumno}
                logoUrl={appConfig?.logoUrl} licenciaturasMetadata={catalogos?.licenciaturasMetadata} />
            </div>
          </details>
        </div>} />}

      <ModalConfirmacion isOpen={showAddConceptoModal} type="info" title="Nuevo concepto"
        message={<div className="space-y-2 text-left">
          <p>El concepto quedará disponible en el catálogo general.</p>
          <label htmlFor="nuevo-concepto-recibo" className={ETIQUETA}>Nombre del concepto</label>
          <input type="text" id="nuevo-concepto-recibo" className="ui-campo w-full uppercase" placeholder="Ej. Titulación"
            value={newConceptoName} onChange={e => setNewConceptoName(e.target.value.toUpperCase())} />
        </div>}
        confirmText="Guardar concepto" confirmDisabled={!newConceptoName.trim()}
        onCancel={() => setShowAddConceptoModal(false)} onConfirm={guardarConcepto} />

      <ModalConfirmacion isOpen={cicloPendienteId !== null} title="Cambiar ciclo del recibo"
        message="Se descartarán los conceptos capturados para este recibo antes de cambiar de ciclo."
        confirmText="Cambiar ciclo" cancelText="Conservar captura"
        onCancel={() => setCicloPendienteId(null)}
        onConfirm={() => {
          if (cicloPendienteId !== null) {
            setFilas([{ localId: Date.now().toString(), cantidad: 1, concepto: '', costo_unitario: '',
              indice_concepto_plan: null }]);
            setCicloModuloId(cicloPendienteId);
          }
          setCicloPendienteId(null);
        }} />
    </div>
  );
}
