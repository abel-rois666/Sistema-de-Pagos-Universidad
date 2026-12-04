import DestinosRecibo from './recibos/DestinosRecibo';
import './recibos/recibosUI.css';
import SeleccionVisible from './ui/SeleccionVisible';
import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { Eye, XCircle, RefreshCw, Printer, Loader2, Upload, Download, AlertCircle, Filter, Pencil, Trash2, Archive, FileText, ArrowLeft } from 'lucide-react';
import Buscador from './ui/Buscador';
import { descargarReciboPdf, generarReciboPdfBlob } from '../lib/printUtils';
import JSZip from 'jszip';
import ReciboPlantillaPDF from './ReciboPlantillaPDF';
import LoadingSkeleton from './LoadingSkeleton';
import type { Recibo, ReciboDetalle, PaymentPlan } from '../types';
import { supabase, cancelarRecibo, updateReciboFactura } from '../lib/supabase';
import {
  SELECT_RECIBO_CON_DETALLES,
  SELECT_RECIBO_DETALLE_COLUMNAS,
  consultarIdsRecibosFiltrados,
  consultarRecibosPaginados,
  consultarRecibosParaExportar,
  consultarRecibosPorIds,
  type FiltrosConsultaRecibos,
  type ReciboPaginadoRaw,
} from '../recibos/consultaRecibos';
import ModalVinculacionFinanciera from './recibos/ModalVinculacionFinanciera';
import { CSV_HEADERS_RECIBOS, generateCSV, downloadCSV, toTitleCase } from '../utils';
import ImportarRegistrosCSV from './ImportarRegistrosCSV';
import { useAppStore } from '../store/useAppStore';
import { useCicloModulo } from '../hooks/useCicloModulo';
import { pagosService } from '../services/pagosService';
import ModalConfirmacion, { ModalConfirmacionProps } from './ui/ModalConfirmacion';

interface Props {
  initialSearchTerm?: string;
  onNavigateToPlan?: (alumnoId: string, folioReciboOrigen?: string, planId?: string) => void;
}

export default function ConsultarRegistros({ initialSearchTerm, onNavigateToPlan }: Props) {
  const { alumnos, ciclos, activeCicloId, catalogos, appConfig, currentUser, refreshAfterPayment: onDataRefresh } = useAppStore();
  const [cicloConsultaId, setCicloConsultaId] = useCicloModulo('consultar-recibos', ciclos, activeCicloId,
    currentUser?.id, { todos: true, valorTodos: '' });
  const activeCiclo = ciclos.find(c => c.id === cicloConsultaId);
  const [recibosRaw, setRecibosRaw] = useState<ReciboPaginadoRaw[]>([]);
  const [totalRecibos, setTotalRecibos] = useState(0);
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exportandoCsv, setExportandoCsv] = useState(false);
  const [seleccionandoTodos, setSeleccionandoTodos] = useState(false);
  const [zipExportRecibos, setZipExportRecibos] = useState<(Recibo & { recibos_detalles: ReciboDetalle[] })[]>([]);
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm || '');
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearchTerm || '');
  // Un acceso por folio no debe quedar oculto por el ciclo consultado en una visita anterior.
  useEffect(() => {
    if (initialSearchTerm) {
      setCicloConsultaId('');
      setSearchTerm(initialSearchTerm);
      setDebouncedSearch(initialSearchTerm);
      setCurrentPage(1);
    }
  }, [initialSearchTerm, setCicloConsultaId]);
  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  const [reciboSeleccionado, setReciboSeleccionado] = useState<(Recibo & { recibos_detalles: ReciboDetalle[] }) | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const tituloReciboRef = useRef<HTMLHeadingElement>(null);
  const exportRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [importarVisible, setImportarVisible] = useState(false);
  
  // -- Filtros Avanzados y Selección Masiva --
  const [showFilters, setShowFilters] = useState(false);
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterMetodoPago, setFilterMetodoPago] = useState('');
  const [filterStartFolio, setFilterStartFolio] = useState('');
  const [filterEndFolio, setFilterEndFolio] = useState('');
  const [filterFactura, setFilterFactura] = useState(false);

  // Modal para capturar folio factura
  const [facturarRecibo, setFacturarRecibo] = useState<any>(null);
  const [folioFiscalInput, setFolioFiscalInput] = useState('');

  const [editingFormaPago, setEditingFormaPago] = useState<any>(null);
  const [formaPagoInput, setFormaPagoInput] = useState('');
  const [bancoInput, setBancoInput] = useState('');

  // -- Edición de Detalles del Recibo (Admin) --
  const [editingFechaPago, setEditingFechaPago] = useState<any>(null);
  const [fechaPagoInput, setFechaPagoInput] = useState('');
  const [editandoConceptoId, setEditandoConceptoId] = useState<string | null>(null);
  const [tempConceptoText, setTempConceptoText] = useState<string>('');
  const [guardandoConcepto, setGuardandoConcepto] = useState(false);
  const [editandoSubtotalId, setEditandoSubtotalId] = useState<string | null>(null);
  const [tempSubtotalMonto, setTempSubtotalMonto] = useState<number>(0);
  const [guardandoSubtotal, setGuardandoSubtotal] = useState(false);
  
  // -- Adición de Nuevo Concepto (Admin) --
  const [isAddingConcept, setIsAddingConcept] = useState(false);
  const [newConceptoText, setNewConceptoText] = useState('');
  const [newConceptoMonto, setNewConceptoMonto] = useState<number | ''>('');
  const [guardandoNewConcept, setGuardandoNewConcept] = useState(false);
  
  const [selectedReceiptIds, setSelectedReceiptIds] = useState<Set<string>>(new Set());
  const [massStatus, setMassStatus] = useState<{ msg: string, isOpen: boolean, results: any[] }>({ msg: '', isOpen: false, results: [] });
  const [isProcessingMass, setIsProcessingMass] = useState(false);
  const [systemConfirmModal, setSystemConfirmModal] = useState<ModalConfirmacionProps>({ isOpen: false, title: '', message: '', onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })) });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  const alumnosMap = React.useMemo(() => new Map(alumnos.map(a => [a.id, a])), [alumnos]);
  const ciclosMap = React.useMemo(() => new Map(ciclos.map(c => [c.id, c])), [ciclos]);
  const alumnosRef = useRef(alumnos);
  alumnosRef.current = alumnos;
  const alumnosCargados = alumnos.length > 0;

  const enriquecerRecibo = React.useCallback(
    (r: ReciboPaginadoRaw): Recibo & { recibos_detalles: ReciboDetalle[] } => {
      const al = r.alumno_id ? alumnosMap.get(r.alumno_id) : undefined;
      const ci = r.ciclo_id ? ciclosMap.get(r.ciclo_id) : undefined;
      return {
        ...r,
        nombre_alumno: al ? al.nombre_completo : (r.nombre_alumno || 'Desconocido'),
        licenciatura: al ? al.licenciatura : (r.licenciatura || ''),
        ciclo_escolar: ci ? ci.nombre : (r.ciclo_escolar || ''),
        recibos_detalles: r.recibos_detalles || [],
      };
    },
    [alumnosMap, ciclosMap],
  );

  const paginatedRecibos = React.useMemo(
    () => recibosRaw.map(enriquecerRecibo),
    [recibosRaw, enriquecerRecibo],
  );

  const filtrosActuales = React.useMemo<FiltrosConsultaRecibos>(
    () => ({
      cicloId: cicloConsultaId,
      searchTerm: debouncedSearch,
      filterStartDate,
      filterEndDate,
      filterMetodoPago,
      filterStartFolio,
      filterEndFolio,
      filterFactura,
    }),
    [
      cicloConsultaId,
      debouncedSearch,
      filterStartDate,
      filterEndDate,
      filterMetodoPago,
      filterStartFolio,
      filterEndFolio,
      filterFactura,
    ],
  );

  const toggleSelection = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newSet = new Set(selectedReceiptIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedReceiptIds(newSet);
  };

  const handleSelectAllFilters = async () => {
    if (totalRecibos === 0) return;
    if (selectedReceiptIds.size === totalRecibos) {
      setSelectedReceiptIds(new Set());
      return;
    }
    setSeleccionandoTodos(true);
    try {
      const ids = await consultarIdsRecibosFiltrados(filtrosActuales, alumnosRef.current);
      setSelectedReceiptIds(new Set(ids));
    } catch (err: any) {
      toast.error('No se pudieron seleccionar todos los resultados: ' + (err?.message || 'Error'));
    } finally {
      setSeleccionandoTodos(false);
    }
  };

  const executeMassCancel = () => {
    if (selectedReceiptIds.size === 0) return;
    
    setSystemConfirmModal({
      isOpen: true,
      title: 'Cancelar Recibos Masivamente',
      message: `¿Estás seguro de cancelar ${selectedReceiptIds.size} recibos seleccionados de forma permanente?`,
      type: 'danger',
      onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
        setIsProcessingMass(true);
        const results: any[] = [];
        let successCount = 0;
        let errorCount = 0;

        for (const id of Array.from(selectedReceiptIds)) {
           const folio = String(paginatedRecibos.find(r => r.id === id)?.folio || id);
           setMassStatus({ isOpen: true, msg: `Cancelando recibo #${folio}...`, results });
           const err = await cancelarRecibo(id as string);
           if (!err) {
             successCount++;
             results.push({ folio, status: 'Éxito', note: 'Cancelado correctamente' });
           } else {
             errorCount++;
             results.push({ folio, status: 'Error', note: err ? String(err) : 'Error desconocido' });
           }
        }

        cargarRecibos();
        setSelectedReceiptIds(new Set());
        setMassStatus({ 
           isOpen: true, 
           msg: `Proceso completado. Éxitos: ${successCount}, Errores: ${errorCount}.`, 
           results 
        });
        setIsProcessingMass(false);
      }
    });
  };

  const executeMassExportZIP = async () => {
    const cantidadObjetivo = selectedReceiptIds.size > 0 ? selectedReceiptIds.size : totalRecibos;
    if (cantidadObjetivo === 0) return;
    if (cantidadObjetivo > 100) {
      toast.error(`Actualmente solo se pueden exportar un máximo de 100 recibos por lote. Has intentado exportar ${cantidadObjetivo}. Por favor, utiliza los filtros o selecciona manualmente una porción más pequeña.`);
      return;
    }

    setIsProcessingMass(true);
    setMassStatus({ isOpen: true, msg: 'Preparando recibos para exportación ZIP...', results: [] });

    try {
      let listToExport: (Recibo & { recibos_detalles: ReciboDetalle[] })[] = [];
      if (selectedReceiptIds.size > 0) {
        const seleccionIds = Array.from(selectedReceiptIds) as string[];
        const enPagina = new Map<string, Recibo & { recibos_detalles: ReciboDetalle[] }>(
          paginatedRecibos.map(r => [r.id, r]),
        );
        const faltantes = seleccionIds.filter(id => !enPagina.has(id));
        const descargados = faltantes.length > 0 ? await consultarRecibosPorIds(faltantes) : [];
        const descargadosMap = new Map<string, Recibo & { recibos_detalles: ReciboDetalle[] }>(
          descargados.map(r => [r.id, enriquecerRecibo(r)]),
        );
        listToExport = seleccionIds
          .map(id => enPagina.get(id) || descargadosMap.get(id))
          .filter((r): r is Recibo & { recibos_detalles: ReciboDetalle[] } => Boolean(r));
      } else {
        const descargados = await consultarRecibosParaExportar(filtrosActuales, alumnosRef.current, 100);
        listToExport = descargados.map(r => enriquecerRecibo(r));
      }

      if (listToExport.length === 0) {
        setMassStatus({ isOpen: false, msg: '', results: [] });
        setIsProcessingMass(false);
        return;
      }

      exportRefs.current = {};
      setZipExportRecibos(listToExport);
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );

      const zip = new JSZip();
      let currentCount = 0;

      for (const r of listToExport) {
         currentCount++;
         setMassStatus({ isOpen: true, msg: `Generando PDF ${currentCount} de ${listToExport.length} (Recibo #${r.folio})...`, results: [] });

         const el = exportRefs.current[r.id];
         if (el) {
            try {
               const blob = await generarReciboPdfBlob(el);
               const safeName = (r.nombre_alumno || 'Alumno').replace(/[^a-zA-Z0-9]/g, '_');
               zip.file(`Recibo_${r.folio}_${safeName}.pdf`, blob);
            } catch (err) {
               console.error(`Error generando PDF para #${r.folio}`, err);
            }
         } else {
           console.warn(`Referencia de PDF no encontrada para recibo ${r.folio}`);
         }
      }

      setMassStatus({ isOpen: true, msg: `Comprimiendo archivo ZIP...`, results: [] });
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Exportacion_Recibos_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch(e) {
      console.error(e);
      toast.error("Error al comprimir el archivo ZIP.");
    } finally {
      setZipExportRecibos([]);
      exportRefs.current = {};
      setMassStatus({ isOpen: false, msg: '', results: [] });
      setIsProcessingMass(false);
    }
  };
  
  // Vincular Modal State
  const [vincularDetalle, setVincularDetalle] = useState<ReciboDetalle | null>(null);
  const [revisionDestinos, setRevisionDestinos] = useState(0);
  // -- Edición de Observaciones --
  const [editandoObsId, setEditandoObsId] = useState<string | null>(null);
  const [tempObsText, setTempObsText] = useState<string>('');
  const [guardandoObs, setGuardandoObs] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm?: () => void;
  }>({ isOpen: false, title: '', message: '' });

  const handleUpdateObs = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Confirmar Ajuste a Nota',
      message: '¿Estás seguro de que deseas sobrescribir la nota aclaratoria original de este concepto? Esta acción actualizará los registros permanentemente.',
      onConfirm: async () => {
         setGuardandoObs(true);
         const textToSave = tempObsText.trim();
         const { error } = await supabase.from('recibos_detalles').update({ observaciones: textToSave }).eq('id', id);
         if (!error) {
            setReciboSeleccionado(prev => {
              if(!prev) return prev;
              return {
                ...prev,
                recibos_detalles: prev.recibos_detalles.map(d => d.id === id ? { ...d, observaciones: textToSave } : d)
              };
            });
            setRecibosRaw(prev => prev.map(r =>
              r.recibos_detalles.some(d => d.id === id)
                ? { ...r, recibos_detalles: r.recibos_detalles.map(d => d.id === id ? { ...d, observaciones: textToSave } : d) }
                : r
            ));
         } else {
            toast.error('Error guardando nota: ' + (error as any).message);
         }
         setGuardandoObs(false);
         setEditandoObsId(null);
         setConfirmModal({ ...confirmModal, isOpen: false });
      }
    });
  };

  const handleUpdateConcepto = (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Confirmar Cambio de Concepto',
      message: '¿Estás seguro de que deseas modificar el nombre del concepto? Esto actualizará los registros de forma permanente.',
      onConfirm: async () => {
         setGuardandoConcepto(true);
         const textToSave = tempConceptoText.trim();
         if (!textToSave) {
           toast.error('El concepto no puede estar vacío');
           setGuardandoConcepto(false);
           return;
         }
         const { error } = await supabase.from('recibos_detalles').update({ concepto: textToSave }).eq('id', id);
         if (!error) {
            setReciboSeleccionado(prev => {
              if(!prev) return prev;
              return {
                ...prev,
                recibos_detalles: prev.recibos_detalles.map(d => d.id === id ? { ...d, concepto: textToSave } : d)
              };
            });
            setRecibosRaw(prev => prev.map(r =>
              r.recibos_detalles.some(d => d.id === id)
                ? { ...r, recibos_detalles: r.recibos_detalles.map(d => d.id === id ? { ...d, concepto: textToSave } : d) }
                : r
            ));
         } else {
            toast.error('Error guardando concepto: ' + (error as any).message);
         }
         setGuardandoConcepto(false);
         setEditandoConceptoId(null);
         setConfirmModal({ ...confirmModal, isOpen: false });
      }
    });
  };

  const handleUpdateSubtotal = (id: string, reciboId: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Confirmar Cambio de Monto',
      message: '¿Estás seguro de que deseas modificar el monto de este concepto? El sistema recalculará automáticamente el total del recibo.',
      onConfirm: async () => {
         setGuardandoSubtotal(true);
         const newMonto = Number(tempSubtotalMonto);
         if (isNaN(newMonto) || newMonto < 0) {
           toast.error('El monto ingresado es inválido');
           setGuardandoSubtotal(false);
           return;
         }

         const detalleOriginal = reciboSeleccionado?.recibos_detalles.find(d => d.id === id);
         const cantidad = detalleOriginal?.cantidad || 1;
         const newCostoUnitario = newMonto / cantidad;

         const { error: errorUpdateDetalle } = await supabase
           .from('recibos_detalles')
           .update({ subtotal: newMonto, costo_unitario: newCostoUnitario })
           .eq('id', id);

         if (errorUpdateDetalle) {
            toast.error('Error guardando monto: ' + (errorUpdateDetalle as any).message);
            setGuardandoSubtotal(false);
            return;
         }

         // Recalcular el total del recibo principal basándose en todos los demás "detalles" cargados más el nuevo modificado
         const uneditedDetalles = reciboSeleccionado?.recibos_detalles.filter(d => d.id !== id) || [];
         const newTotal = uneditedDetalles.reduce((acc, d) => acc + d.subtotal, 0) + newMonto;

         const { error: errorUpdateRecibo } = await supabase
           .from('recibos')
           .update({ total: newTotal })
           .eq('id', reciboId);

         if (errorUpdateRecibo) {
            toast.error('Aviso: Se actualizó el concepto pero hubo un error recalculando el total del recibo en BD: ' + (errorUpdateRecibo as any).message);
         }

         // Actualizamos de forma reactiva local
         setReciboSeleccionado(prev => {
            if(!prev) return prev;
            return {
              ...prev,
              total: newTotal,
              recibos_detalles: prev.recibos_detalles.map(d => d.id === id ? { ...d, subtotal: newMonto, costo_unitario: newCostoUnitario } : d)
            };
         });
         
         // Refrescamos localmente en el listado de recibos consultado
         setRecibosRaw(oldRecibos => oldRecibos.map(r => {
             if (r.id === reciboId) {
                return {
                    ...r,
                    total: newTotal,
                    recibos_detalles: r.recibos_detalles.map(d => d.id === id ? { ...d, subtotal: newMonto, costo_unitario: newCostoUnitario } : d)
                };
             } return r;
         }));

         setGuardandoSubtotal(false);
         setEditandoSubtotalId(null);
         setConfirmModal({ ...confirmModal, isOpen: false });
      }
    });
  };

  const handleAddConcepto = async (reciboId: string) => {
    if (!newConceptoText.trim() || Number(newConceptoMonto) <= 0) {
      toast.error("Introduce un nombre y un monto válido superior a $0");
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Confirmar Nuevo Concepto',
      message: 'Al guardar, el nuevo sub-concepto se añadirá a este recibo y el TOTAL DEL RECIBO AUMENTARÁ automáticamente por este monto. ¿Estás seguro de continuar?',
      onConfirm: async () => {
        setGuardandoNewConcept(true);
        const monto = Number(newConceptoMonto);
        
        const nuevoDetalle = {
          recibo_id: reciboId,
          concepto: newConceptoText.trim(),
          cantidad: 1,
          costo_unitario: monto,
          subtotal: monto
        };

        const { data: insertado, error: errInsert } = await supabase
          .from('recibos_detalles')
          .insert(nuevoDetalle)
          .select(SELECT_RECIBO_DETALLE_COLUMNAS)
          .single();

        if (errInsert || !insertado) {
          toast.error("Error al guardar concepto: " + (errInsert as any).message);
          setGuardandoNewConcept(false);
          setConfirmModal({ ...confirmModal, isOpen: false });
          return;
        }

        const oldDetalles = reciboSeleccionado?.recibos_detalles || [];
        const newTotal = oldDetalles.reduce((acc, d) => acc + d.subtotal, 0) + monto;

        const { error: errUpdateTotal } = await supabase
          .from('recibos')
          .update({ total: newTotal })
          .eq('id', reciboId);

        if (errUpdateTotal) {
          toast.error("Aviso: El concepto se creó, pero falló recalculando el total maestro en Base de Datos: " + errUpdateTotal.message);
        }

        setReciboSeleccionado(prev => {
          if(!prev) return prev;
          return {
            ...prev,
            total: newTotal,
            recibos_detalles: [...prev.recibos_detalles, insertado]
          };
        });

        setRecibosRaw(oldRecibos => oldRecibos.map(r => {
          if (r.id === reciboId) {
            return {
              ...r,
              total: newTotal,
              recibos_detalles: [...r.recibos_detalles, insertado]
            };
          }
          return r;
        }));

        setGuardandoNewConcept(false);
        setIsAddingConcept(false);
        setNewConceptoText('');
        setNewConceptoMonto('');
        setConfirmModal({ ...confirmModal, isOpen: false });
      }
    });
  };

  const handleUnlinkDetail = (detalleId: string) => {
      if (!reciboSeleccionado) return;
      
      setSystemConfirmModal({
        isOpen: true,
        title: 'Desvincular Cobro',
        message: 'Se quitará la referencia entre este detalle y el plan. El recibo, la factura y el estado de pago histórico no cambiarán; revísalos antes de volver a conciliar.',
        type: 'warning',
        onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
        onConfirm: async () => {
          setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
          const { error } = await supabase.rpc('desvincular_detalle_recibo_plan', { p_detalle_id: detalleId });
          if (error) { toast.error('Error: ' + error.message); return; }

          setRevisionDestinos(v => v+1);

          setReciboSeleccionado(prev => {
              if (!prev) return prev;
              return {
                  ...prev,
                  recibos_detalles: prev.recibos_detalles.map(dd => dd.id === detalleId ? { ...dd, indice_concepto_plan: null as any } : dd)
              };
          });
          setRecibosRaw(prev => prev.map(r =>
            r.id === reciboSeleccionado.id
              ? { ...r, recibos_detalles: r.recibos_detalles.map(dd => dd.id === detalleId ? { ...dd, indice_concepto_plan: null as any } : dd) }
              : r
          ));
          if (onDataRefresh && reciboSeleccionado.alumno_id) {
            void onDataRefresh({ alumnoId: reciboSeleccionado.alumno_id, actualizarPlanesAlumno: true });
          }
        }
      });
  };

  const handleExportCSV = async () => {
    if (exportandoCsv) return;
    setExportandoCsv(true);
    try {
      const recibosExport: (Recibo & { recibos_detalles: ReciboDetalle[] })[] = (
        await consultarRecibosParaExportar(filtrosActuales, alumnosRef.current)
      ).map(r => enriquecerRecibo(r));
      const rows: string[][] = recibosExport.map(r => {
        const cols = [
          r.nombre_alumno || '',
          r.folio?.toString() || '',
          r.fecha_recibo || '',
          (r.total - (r.uso_saldo_a_favor || 0)).toString() || '0',
          r.fecha_pago || '',
          r.estatus || '',
          r.requiere_factura ? 'SÍ' : 'NO',
          r.estatus_factura || 'NO APLICA',
          r.folio_fiscal || ''
        ];
        const dets = r.recibos_detalles || [];
        for (let i = 0; i < 5; i++) {
          const d = dets[i];
          if (d) {
             cols.push(d.cantidad?.toString() || '');
             cols.push(d.concepto || '');
             cols.push(d.costo_unitario?.toString() || '');
             cols.push(d.subtotal?.toString() || '');
             cols.push(r.forma_pago || '');
             cols.push(r.banco || '');
          } else {
             cols.push('', '', '', '', '', '');
          }
        }
        return cols;
      });
      const csvContent = generateCSV(CSV_HEADERS_RECIBOS, rows);
      downloadCSV(csvContent, `recibos_historial.csv`);
    } catch (err: any) {
      toast.error('No se pudo exportar el historial CSV: ' + (err?.message || 'Error'));
    } finally {
      setExportandoCsv(false);
    }
  };

  useEffect(() => {
    if (reciboSeleccionado?.id) tituloReciboRef.current?.focus({ preventScroll: true });
  }, [reciboSeleccionado?.id]);

  const cerrarDetalle = () => {
    const id = reciboSeleccionado?.id;
    setReciboSeleccionado(null);
    if (id) requestAnimationFrame(() => document.getElementById('abrir-recibo-' + id)?.focus({ preventScroll: true }));
  };

  const actualizarReciboEnVista = (id: string, cambios: Partial<Recibo>) => {
    setRecibosRaw(prev => prev.map(recibo => recibo.id === id ? { ...recibo, ...cambios } : recibo));
    setReciboSeleccionado(prev => prev?.id === id ? { ...prev, ...cambios } : prev);
  };

  const handleImprimir = async () => {
    if (!printRef.current || !reciboSeleccionado) return;
    setIsGeneratingPDF(true);
    try {
      const fileName = `Recibo_${reciboSeleccionado.folio}_${reciboSeleccionado.nombre_alumno.replace(/\s+/g, '_')}.pdf`;
      await descargarReciboPdf(printRef.current, fileName);
    } catch (err) {
      console.error('Error generando PDF', err);
      toast.error('Error generando PDF');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const cargarRecibos = React.useCallback(() => {
    setReloadTick(v => v + 1);
  }, []);

  useEffect(() => {
    let vigente = true;
    const controller = new AbortController();
    setLoading(true);

    consultarRecibosPaginados(
      filtrosActuales,
      currentPage,
      itemsPerPage,
      alumnosRef.current,
      controller.signal,
    )
      .then(({ recibos: filas, total }) => {
        if (!vigente) return;
        setRecibosRaw(filas);
        setTotalRecibos(total);
        if (currentPage > 1 && total > 0 && (currentPage - 1) * itemsPerPage >= total) {
          setCurrentPage(Math.max(1, Math.ceil(total / itemsPerPage)));
        }
      })
      .catch((err: any) => {
        if (!vigente || err?.name === 'AbortError') return;
        console.error('Error al cargar recibos', err);
      })
      .finally(() => {
        if (vigente) setLoading(false);
      });

    return () => {
      vigente = false;
      controller.abort();
    };
  }, [filtrosActuales, currentPage, itemsPerPage, reloadTick, alumnosCargados]);

  const handleCancelar = (id: string) => {
    setSystemConfirmModal({
      isOpen: true,
      title: 'Cancelar Recibo',
      message: '¿Estás seguro de cancelar este recibo? El estatus del Plan de Pagos NO se revertirá automáticamente.',
      type: 'danger',
      onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
        const err = await cancelarRecibo(id);
        if (!err) {
          cargarRecibos();
          if (reciboSeleccionado?.id === id) {
            setReciboSeleccionado(prev => prev ? { ...prev, estatus: 'CANCELADO' } : null);
          }
        } else {
          toast.error('Error cancelando recibo: ' + err);
        }
      }
    });
  };

  const handleBorrarFisico = (id: string, folio: number) => {
    setSystemConfirmModal({
      isOpen: true,
      title: 'Eliminar recibo de prueba',
      confirmText: 'Eliminar recibo de prueba',
      message: `Se eliminará permanentemente el recibo #${folio} y sus detalles. Esta acción no se puede deshacer. Úsala únicamente para recibos de prueba; los cobros reales deben conservarse. Se conserva la secuencia: no se renumeran otros recibos ni se libera este folio para reutilizarlo.`,
      type: 'danger',
      onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        const result = await pagosService.borrarReciboAdmin(id);
        if (result.success) {
          setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
          toast.success(`Recibo de prueba #${folio} eliminado.`);
          if (reciboSeleccionado?.id === id) {
            setReciboSeleccionado(null);
          }
          await cargarRecibos();
        } else {
          throw new Error(result.error.message);
        }
      }
    });
  };

  const handleToggleFactura = async (id: string, currentRequiereFactura: boolean, currentFacturaEstatus: string) => {
    const newStatus = !currentRequiereFactura;
    
    const executeToggle = async () => {
      const newEstatusFactura = newStatus ? 'PENDIENTE' : 'NO APLICA';
      const updatePayload: any = {
          requiere_factura: newStatus,
          estatus_factura: newEstatusFactura,
      };
      if (!newStatus) {
          updatePayload.folio_fiscal = null;
      }

      const { error } = await supabase
        .from('recibos')
        .update(updatePayload)
        .eq('id', id);

      if (error) {
        toast.error('Error al actualizar opciones de factura: ' + error.message);
        return;
      }

      setReciboSeleccionado(prev => {
        if (!prev) return prev;
        return { ...prev, ...updatePayload };
      });

      setRecibosRaw(oldRecibos => oldRecibos.map(r => {
        if (r.id === id) {
          return { ...r, ...updatePayload };
        }
        return r;
      }));
    };

    // Si se desea desactivar y ya tiene un folio, confirmar
    if (!newStatus && currentFacturaEstatus === 'FACTURADO') {
       setSystemConfirmModal({
         isOpen: true,
         title: 'Remover Factura',
         message: "Este recibo ya tiene un folio fiscal asignado. Si quitas la opción de factura, perderás el folio fiscal registrado en este recibo. ¿Deseas continuar?",
         type: 'warning',
         onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
         onConfirm: async () => {
           setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
           await executeToggle();
         }
       });
       return;
    }
    
    await executeToggle();
  };

  const totalPages = Math.ceil(totalRecibos / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + paginatedRecibos.length, totalRecibos);

  return (
    <div className="relative flex h-[min(48rem,85dvh)] min-w-0 overflow-hidden text-[var(--ui-texto)]">
      
      {/* Lista lateral — en móvil ocupa el 100% y se oculta si hay recibo seleccionado */}
      <div className={`
        flex flex-col
        w-full min-w-0 lg:w-[400px] shrink-0
        absolute lg:relative inset-0
        ${reciboSeleccionado ? 'invisible lg:visible' : 'visible'}
        border-r border-[#e5e7eb] dark:border-gray-800 bg-[#f2f3f5] dark:bg-gray-900
        z-10
      `}>
        <div className="p-3 border-b border-[#e5e7eb] dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col gap-2">
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-[var(--ui-texto)]">Historial</h2>
            <div className="recibos-herramientas flex flex-wrap items-center gap-1">
              <button onClick={() => setShowFilters(!showFilters)} className="ui-boton ui-boton-secundario recibos-accion-historial" aria-expanded={showFilters} aria-controls="filtros-historial-recibos">
                <Filter size={13} className="shrink-0" aria-hidden="true" />
                <span className="text-xs">Filtros</span>
              </button>
              <button
                onClick={() => {
                  setFilterFactura(v => !v);
                  setCurrentPage(1);
                }}
                className="ui-boton ui-boton-secundario recibos-accion-historial !text-amber-800 dark:!text-amber-300"
                aria-pressed={filterFactura} aria-label="Solo facturas pendientes"
              >
                <FileText size={13} className="shrink-0" />
                <span className="text-xs">Facturas</span>
              </button>
              {currentUser?.rol !== 'CAJERO' && (
                <>
                  <button
                    onClick={() => setImportarVisible(true)}
                    className="ui-boton ui-boton-secundario recibos-accion-historial !border-blue-300 !text-blue-700 dark:!border-blue-800 dark:!text-blue-400"
                    aria-label="Importar CSV"
                    title="Importar CSV"
                  >
                    <Upload size={13} className="shrink-0" />
                    <span className="text-xs">Importar</span>
                  </button>
                  <button
                    onClick={() => void handleExportCSV()}
                    disabled={exportandoCsv}
                    className="ui-boton ui-boton-secundario recibos-accion-historial !border-emerald-300 !text-emerald-700 dark:!border-emerald-800 dark:!text-emerald-400"
                    aria-label="Exportar CSV"
                    title="Exportar CSV"
                  >
                    {exportandoCsv ? <Loader2 size={13} className="shrink-0 animate-spin" /> : <Download size={13} className="shrink-0" />}
                    <span className="text-xs">Exportar</span>
                  </button>
                </>
              )}
              <button onClick={cargarRecibos} className="text-blue-600 dark:text-blue-400 hover:bg-[rgba(0,0,0,0.03)] dark:hover:bg-blue-900/30 p-1.5 rounded-[8px] transition-colors flex items-center gap-1" title="Actualizar">
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <label htmlFor="ciclo-consulta-recibos" className="text-xs font-bold text-slate-600 dark:text-slate-300">
            Ciclo de los recibos
          </label>
          <select id="ciclo-consulta-recibos" value={cicloConsultaId}
            onChange={event => {
              setCicloConsultaId(event.target.value);
              setCurrentPage(1);
              setSelectedReceiptIds(new Set());
              setReciboSeleccionado(null);
            }}
            className="ui-campo w-full font-semibold !min-h-9 dark:!bg-slate-800">
            <option value="">Todos los ciclos</option>
            {[...ciclos].sort((a, b) => b.nombre.localeCompare(a.nombre, 'es-MX')
              || (a.tipo_periodo || '').localeCompare(b.tipo_periodo || '', 'es-MX')).map(ciclo =>
              <option key={ciclo.id} value={ciclo.id}>{ciclo.nombre} · {ciclo.tipo_periodo}</option>)}
          </select>
          <Buscador etiqueta="Buscar recibo" placeholder="Buscar por folio, nombre o fecha…"
            valor={searchTerm} onChange={valor => { setSearchTerm(valor); setCurrentPage(1); }} className="recibos-busqueda [&>label]:sr-only"/>
          
          {showFilters && (
            <div id="filtros-historial-recibos" className="mt-2 p-3 bg-[#f2f3f5] dark:bg-[#1c2228] rounded-[8px] border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] text-sm flex flex-col gap-2">
              <div className="flex gap-2">
                 <div className="flex-1 min-w-0">
                   <label className="mb-1 block text-sm font-semibold" htmlFor="recibos-desde">Fecha de inicio</label>
                   <input type="date" id="recibos-desde" value={filterStartDate} onChange={e => { setFilterStartDate(e.target.value); setCurrentPage(1); }} className="ui-campo w-full" />
                 </div>
                 <div className="flex-1">
                   <label className="mb-1 block text-sm font-semibold" htmlFor="recibos-hasta">Fecha de término</label>
                   <input type="date" id="recibos-hasta" value={filterEndDate} onChange={e => { setFilterEndDate(e.target.value); setCurrentPage(1); }} className="ui-campo w-full" />
                 </div>
              </div>
              <div className="flex gap-2">
                 <div className="flex-1 min-w-0">
                   <label className="mb-1 block text-sm font-semibold" htmlFor="recibos-folio-desde">Folio inicial</label>
                   <input type="number" id="recibos-folio-desde" value={filterStartFolio} onChange={e => { setFilterStartFolio(e.target.value); setCurrentPage(1); }} className="ui-campo w-full" min="1" />
                 </div>
                 <div className="flex-1">
                   <label className="mb-1 block text-sm font-semibold" htmlFor="recibos-folio-hasta">Folio final</label>
                   <input type="number" id="recibos-folio-hasta" value={filterEndFolio} onChange={e => { setFilterEndFolio(e.target.value); setCurrentPage(1); }} className="ui-campo w-full" min="1" />
                 </div>
              </div>
              <div>
                 <label className="mb-1 block text-sm font-semibold" htmlFor="recibos-metodo">Forma de pago</label>
                 <select id="recibos-metodo" value={filterMetodoPago} onChange={e => { setFilterMetodoPago(e.target.value); setCurrentPage(1); }} className="ui-campo w-full">
                   <option value="">Cualquiera</option>
                   <option value="Depósito Bancario">Depósito Bancario</option>
                   <option value="Transferencia bancaria">Transferencia bancaria</option>
                   <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                   <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                   <option value="Efectivo">Efectivo</option>
                 </select>
              </div>
              <div className="flex justify-end mt-1">
                 <button onClick={() => {
                   setFilterStartDate(''); setFilterEndDate(''); setFilterMetodoPago(''); setFilterStartFolio(''); setFilterEndFolio(''); setCurrentPage(1);
                 }} className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 font-bold underline">Limpiar filtros</button>
              </div>
            </div>
          )}
        </div>
        
        {/* Acciones Masivas */}
        <div className="bg-white dark:bg-gray-900 px-3 py-1 border-b border-[#e5e7eb] dark:border-gray-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
           <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <label className="inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap text-xs font-semibold"><SeleccionVisible etiqueta="Seleccionar recibos de esta página" className="size-4 shrink-0 rounded accent-[var(--ui-accion)] cursor-pointer"
                     visibles={paginatedRecibos.map(r => r.id)} seleccion={[...selectedReceiptIds]}
                     onChange={(e) => {
                       const visibleIds = paginatedRecibos.map(r => r.id);
                       if (e.target.checked) {
                          const newSet = new Set(selectedReceiptIds);
                          visibleIds.forEach(id => newSet.add(id));
                          setSelectedReceiptIds(newSet);
                       } else {
                          const newSet = new Set(selectedReceiptIds);
                          visibleIds.forEach(id => newSet.delete(id));
                          setSelectedReceiptIds(newSet);
                       }
                     }} /> Esta página</label>
              <div className="flex items-center gap-1">
                 <button type="button" onClick={() => void handleSelectAllFilters()} disabled={!totalRecibos || seleccionandoTodos}
                   className="ui-boton ui-boton-discreto !min-h-7 !p-1 !text-xs">
                    {seleccionandoTodos
                      ? 'Seleccionando…'
                      : selectedReceiptIds.size === totalRecibos && totalRecibos > 0
                        ? 'Quitar selección'
                        : 'Todos los resultados'} ({totalRecibos})
                 </button>
              </div>
           </div>
           
           {selectedReceiptIds.size > 0 && (
             <div className="flex gap-1.5">
               {currentUser?.rol === 'ADMINISTRADOR' && (
                 <button onClick={executeMassCancel} className="bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 px-2 py-1 rounded border border-red-200 flex items-center gap-1 font-bold transition-colors" title="Cancelar Múltiples">
                    <Trash2 size={13} />
                 </button>
               )}
               {currentUser?.rol !== 'CAJERO' && (
                 <button onClick={executeMassExportZIP} className="bg-blue-50 text-blue-600 hover:bg-blue-100 px-2 py-1 rounded border border-blue-200 flex items-center gap-1 font-bold transition-colors" title="Exportar ZIP Múltiple">
                    <Archive size={13} /> ({selectedReceiptIds.size})
                 </button>
               )}
             </div>
           )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading ? (
            <LoadingSkeleton type="list" text="Cargando recibos..." />
          ) : paginatedRecibos.length === 0 ? (
            <div className="text-center p-4 ui-texto-tenue text-sm">No se encontraron recibos.</div>
          ) : (
            paginatedRecibos.map(r => (
              <div 
                key={r.id} 
                className={`py-2.5 px-3 border-b border-[#f2f3f5] dark:border-[rgba(255,255,255,0.04)] odd:bg-white even:bg-[#f8faff] dark:odd:bg-[#181e25] dark:even:bg-[#1c2228] hover:bg-[#eef2ff] dark:hover:bg-[rgba(255,255,255,0.06)] transition-colors cursor-pointer ${reciboSeleccionado?.id === r.id ? '!bg-[#e0e7ff] dark:!bg-indigo-900/40 shadow-inner border-l-4 !border-l-[#1456f0]' : 'border-l-4 border-l-transparent'}`}
                onClick={() => setReciboSeleccionado(r)}
              >
                <div className="flex gap-2.5">
                   <div className="flex items-start pt-[3px]" onClick={e => e.stopPropagation()}>
                     <input type="checkbox" aria-label={'Marcar recibo R-' + r.folio} className="w-4 h-4 rounded text-blue-600 cursor-pointer border-gray-300"
                            checked={selectedReceiptIds.has(r.id)} 
                            onChange={(e) => toggleSelection(r.id, e as any)} />
                   </div>
                   <div className="min-w-0 flex-1 cursor-pointer">
                       <div className="flex flex-wrap justify-between items-center gap-1 mb-0.5">
                         <button type="button" id={'abrir-recibo-' + r.id} aria-label={'Abrir recibo R-' + r.folio}
                           onClick={evento => { evento.stopPropagation(); setReciboSeleccionado(r); }}
                           className="ui-boton ui-boton-discreto !min-h-0 !px-0 !py-0 !text-[13px] !font-bold hover:underline">Folio: {r.folio}</button>
                         <div className="flex items-center gap-1 flex-wrap">
                           <span className={`rounded border border-current/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${r.estatus === 'ACTIVO' ? 'ui-estado-exito' : 'ui-estado-error'}`}>
                             {r.estatus === 'ACTIVO' ? 'Activo' : r.estatus === 'CANCELADO' ? 'Cancelado' : r.estatus}
                           </span>
                           {r.requiere_factura && (
                             r.estatus_factura === 'FACTURADO' && currentUser?.rol !== 'ADMINISTRADOR' ? (
                               <span className="ui-estado-info rounded px-2 py-1 text-xs" title={r.folio_fiscal || undefined}>Facturado</span>
                             ) : (
                               <button type="button"
                                 className="ui-boton ui-boton-secundario !min-h-8 !px-2 !py-1 !text-xs"
                                 aria-label={(r.estatus_factura === 'FACTURADO' ? 'Modificar factura del recibo R-' : 'Asentar factura del recibo R-') + r.folio}
                                 onClick={e => {
                                   e.stopPropagation();
                                   setFacturarRecibo(r);
                                   setFolioFiscalInput(r.folio_fiscal || '');
                                 }}>
                                 {r.estatus_factura === 'FACTURADO' ? 'Facturado' : 'Asentar factura'}
                               </button>
                             )
                           )}
                         </div>
                       </div>
                       <div className="text-[13px] font-semibold text-[#222222] dark:text-gray-100 leading-tight break-words">{toTitleCase(r.nombre_alumno)}</div>
                      <div className="flex justify-between items-center mt-1 text-[11px] ui-texto-tenue">
                        <div className="flex flex-col items-end w-full">
                          {(r.uso_saldo_a_favor || 0) > 0 && (
                            <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-100 mb-0.5">
                              Monedero: -${r.uso_saldo_a_favor!.toFixed(2)}
                            </span>
                          )}
                          <span className="font-bold text-[#45515e] dark:text-gray-200">Caja: ${(r.total - (r.uso_saldo_a_favor || 0)).toFixed(2)}</span>
                        </div>
                      </div>
                   </div>
                </div>
              </div>
            ))
          )}
        </div>

        {totalRecibos > 0 && (
          <div className="p-3 border-t border-[#e5e7eb] dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs ui-texto-tenue font-medium">
              <span className="text-xs ui-texto-tenue font-medium">{startIndex + 1}-{endIndex} de {totalRecibos}</span>
              <select 
                aria-label="Recibos por página" className="ui-campo !min-h-8 !px-2 !text-xs"
                value={itemsPerPage}
                onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
              >
                <option value={10}>10/pág</option>
                <option value={20}>20/pág</option>
                <option value={50}>50/pág</option>
                <option value={100}>100/pág</option>
              </select>
            </div>
            <div className="flex justify-between items-center gap-1">
              <button 
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => p - 1)}
                className="ui-boton ui-boton-secundario flex-1 !min-h-8 !px-2 !py-1 !text-xs"
              >
                Anterior
              </button>
              <button 
                disabled={currentPage === totalPages || totalPages === 0}
                onClick={() => setCurrentPage(p => p + 1)}
                className="ui-boton ui-boton-secundario flex-1 !min-h-8 !px-2 !py-1 !text-xs"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detalle del recibo — en móvil ocupa pantalla completa cuando hay recibo seleccionado */}
      <div className={`
        bg-[#f2f3f5] dark:bg-gray-950 overflow-y-auto
        w-full min-w-0 lg:flex-1
        absolute lg:relative inset-0
        ${reciboSeleccionado ? 'visible' : 'invisible lg:visible'}
        z-20 lg:z-auto
      `}>
        {/* Barra de navegación móvil — solo visible en pantallas pequeñas */}
        {reciboSeleccionado && (
          <div className="lg:hidden flex flex-wrap items-center gap-2 px-4 py-3 bg-white dark:bg-gray-900 border-b border-[#e5e7eb] dark:border-gray-800 sticky top-0 z-10">
            <button
              type="button" onClick={cerrarDetalle}
              className="ui-boton ui-boton-discreto"
            >
              <ArrowLeft size={18} />
              <span>Volver al historial</span>
            </button>
          </div>
        )}
        {reciboSeleccionado ? (
          <div className="mx-auto min-w-0 max-w-4xl p-3 sm:p-5">
            <header className="mb-4 space-y-4 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4 sm:p-5">
              <div className="ui-cabecera-seccion">
                <div className="min-w-0">
                  <h2 ref={tituloReciboRef} tabIndex={-1} className="ui-titulo text-[var(--ui-texto)]">
                    Recibo R-{reciboSeleccionado.folio}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (reciboSeleccionado.estatus === 'ACTIVO' ? 'ui-estado-exito' : 'ui-estado-error')}>
                      {reciboSeleccionado.estatus === 'ACTIVO' ? 'Activo' : reciboSeleccionado.estatus === 'CANCELADO' ? 'Cancelado' : reciboSeleccionado.estatus}
                    </span>
                    <span className="ui-texto-secundario">{reciboSeleccionado.fecha_recibo}</span>
                    {reciboSeleccionado.estatus_factura === 'FACTURADO' && (
                      <span className="ui-estado-info max-w-full break-words rounded px-2 py-1 text-xs">Factura {reciboSeleccionado.folio_fiscal}</span>
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="ui-texto-secundario text-xs font-semibold">Total pagado en caja</p>
                  <p className="text-lg font-semibold tabular-nums text-[var(--ui-texto)]">
                    {'$' + (reciboSeleccionado.total - (reciboSeleccionado.uso_saldo_a_favor || 0)).toFixed(2)}
                  </p>
                </div>
              </div>
              {currentUser?.rol !== 'CAJERO' && (
                <div className="flex flex-wrap gap-2 border-t border-[var(--ui-borde)] pt-3">
                  <button type="button" onClick={handleImprimir} disabled={isGeneratingPDF} className="ui-boton ui-boton-secundario">
                    {isGeneratingPDF ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Printer size={16} aria-hidden="true" />}
                    Imprimir
                  </button>
                  {reciboSeleccionado.estatus === 'ACTIVO' && (
                    <button type="button" onClick={() => handleCancelar(reciboSeleccionado.id)} className="ui-boton ui-boton-secundario">
                      <XCircle size={16} aria-hidden="true" /> Cancelar recibo
                    </button>
                  )}
                  {currentUser?.rol === 'ADMINISTRADOR' && (
                    <button type="button" onClick={() => handleBorrarFisico(reciboSeleccionado.id, reciboSeleccionado.folio)}
                      className="ui-boton ui-boton-secundario !text-[var(--ui-error-texto)]" title="Eliminar permanentemente un recibo de prueba">
                      <Trash2 size={16} aria-hidden="true" /> Borrar recibo de prueba
                    </button>
                  )}
                </div>
              )}
            </header>

            {reciboSeleccionado.estatus === 'CANCELADO' && (
              <div className="bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-200 p-3 rounded-[13px] font-bold mb-5 text-center border border-red-200 dark:border-red-800 text-sm">
                ⚠️ ESTE RECIBO ESTÁ CANCELADO
              </div>
            )}

            <DestinosRecibo key={`${revisionDestinos}:${JSON.stringify(reciboSeleccionado.recibos_detalles)}`} detalleIds={(reciboSeleccionado.recibos_detalles || []).map(d=>d.id)}
              onVerPlan={onNavigateToPlan ? planId => onNavigateToPlan(reciboSeleccionado.alumno_id, String(reciboSeleccionado.folio), planId) : undefined} />

            {/* Info cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
              <div className="bg-white dark:bg-gray-900 rounded-[13px] p-4 border border-[#e5e7eb] dark:border-gray-800 shadow-[var(--shadow-subtle)]">
                <p className="ui-seccion mb-2 text-[var(--ui-texto)]">Alumno</p>
                <p className="font-bold text-gray-900 dark:text-white text-sm leading-snug">{toTitleCase(reciboSeleccionado.nombre_alumno)}</p>
                {reciboSeleccionado.licenciatura && (
                  <p className="text-xs ui-texto-tenue mt-0.5">{toTitleCase(reciboSeleccionado.licenciatura)}</p>
                )}
              </div>
              <div className="bg-white dark:bg-gray-900 rounded-[13px] p-4 border border-[#e5e7eb] dark:border-gray-800 shadow-[var(--shadow-subtle)]">
                <p className="ui-seccion mb-2 text-[var(--ui-texto)]">Información de pago</p>
                <div className="space-y-1 text-xs text-[#45515e] dark:text-[var(--ui-tenue)]">
                  <div className="flex items-center justify-between">
                    <span>Fecha del recibo</span>
                    <span className="font-semibold text-[#222222] dark:text-gray-200">{reciboSeleccionado.fecha_recibo}</span>
                  </div>
                  <div className="flex items-center justify-between group">
                    <span>Fecha de pago</span>
                    <span className="font-semibold text-[#222222] dark:text-gray-200 flex items-center gap-1">
                      {reciboSeleccionado.fecha_pago}
                      {currentUser?.rol === 'ADMINISTRADOR' && (
                         <button onClick={() => { setEditingFechaPago(reciboSeleccionado); setFechaPagoInput(reciboSeleccionado.fecha_pago || ''); }} type="button" className="ui-boton ui-boton-discreto !min-h-8 !px-2 !py-1" aria-label="Modificar fecha de pago" title="Modificar fecha de pago"><Pencil size={15} aria-hidden="true" /></button>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between group">
                    <span>Forma de pago</span>
                    <span className="font-semibold text-[#222222] dark:text-gray-200 flex items-center gap-1">
                      {reciboSeleccionado.forma_pago}
                      {currentUser?.rol === 'ADMINISTRADOR' && (
                         <button onClick={() => { setEditingFormaPago(reciboSeleccionado); setFormaPagoInput(reciboSeleccionado.forma_pago || ''); setBancoInput(reciboSeleccionado.banco || ''); }} type="button" className="ui-boton ui-boton-discreto !min-h-8 !px-2 !py-1" aria-label="Modificar forma de pago" title="Modificar forma de pago"><Pencil size={15} aria-hidden="true" /></button>
                      )}
                    </span>
                  </div>
                  {reciboSeleccionado.banco && reciboSeleccionado.banco !== 'NO APLICA' && (
                    <div className="flex items-center justify-between group">
                      <span>Banco:</span>
                      <span className="font-semibold text-[#222222] dark:text-gray-200 flex items-center gap-1">
                         {reciboSeleccionado.banco}
                         {currentUser?.rol === 'ADMINISTRADOR' && (
                            <button onClick={() => { setEditingFormaPago(reciboSeleccionado); setFormaPagoInput(reciboSeleccionado.forma_pago || ''); setBancoInput(reciboSeleccionado.banco || ''); }} type="button" className="ui-boton ui-boton-discreto !min-h-8 !px-2 !py-1" aria-label="Modificar banco" title="Modificar banco"><Pencil size={15} aria-hidden="true" /></button>
                         )}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 mt-2 border-t border-[#f2f3f5] dark:border-gray-800">
                    <span>Requiere factura</span>
                    {currentUser?.rol === 'ADMINISTRADOR' ? (
                      <button
                        onClick={() => handleToggleFactura(reciboSeleccionado.id, !!reciboSeleccionado.requiere_factura, reciboSeleccionado.estatus_factura || 'NO APLICA')}
                        className={`font-semibold px-2.5 py-0.5 rounded transition-colors text-xs ${
                          reciboSeleccionado.requiere_factura 
                            ? 'bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-300' 
                            : 'bg-gray-100 text-[#45515e] hover:bg-gray-200 dark:bg-[#1c2228] dark:text-gray-300 dark:hover:bg-gray-700'
                        }`}
                        title={reciboSeleccionado.requiere_factura ? 'Clic para desactivar' : 'Clic para activar'}
                      >
                        {reciboSeleccionado.requiere_factura ? 'SÍ (Facturable)' : 'NO'}
                      </button>
                    ) : (
                      <span className={`font-semibold px-2.5 py-0.5 rounded text-xs ${
                        reciboSeleccionado.requiere_factura 
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400 border border-amber-200 dark:border-amber-800' 
                          : 'bg-[#eef2ff] text-[#45515e] dark:bg-[#1c2228] dark:text-[var(--ui-tenue)] border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)]'
                      }`}>
                        {reciboSeleccionado.requiere_factura ? 'SÍ (Facturable)' : 'NO'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Tabla de conceptos */}
            <div className="bg-white dark:bg-gray-900 rounded-[13px] border border-[#e5e7eb] dark:border-gray-800 overflow-hidden shadow-[var(--shadow-subtle)] mb-5">
              <div className="px-4 py-3 border-b border-[#f2f3f5] dark:border-gray-800 bg-[#f2f3f5] dark:bg-gray-800/50">
                <h3 className="ui-seccion text-[var(--ui-texto)]">Conceptos cobrados</h3>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {(reciboSeleccionado.recibos_detalles || []).map(d => (
                  <div key={d.id} className="flex items-start gap-3 px-4 py-3 hover:bg-[#f2f3f5] dark:hover:bg-gray-800/50 transition-colors">
                    <div className="shrink-0 w-7 h-7 rounded-[8px] bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center">
                      <span className="text-xs font-black text-blue-600 dark:text-blue-400">{d.cantidad}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 group">
                        <p className="text-sm font-semibold text-[#222222] dark:text-gray-200">{d.concepto}</p>
                        {currentUser?.rol === 'ADMINISTRADOR' && editandoConceptoId !== d.id && (
                          <button onClick={() => { setEditandoConceptoId(d.id); setTempConceptoText(d.concepto || ''); }} type="button" className="ui-boton ui-boton-discreto !min-h-8 !px-2 !py-1" aria-label="Editar concepto" title="Editar concepto"><Pencil size={15} aria-hidden="true" /></button>
                        )}
                      </div>
                      {editandoConceptoId === d.id && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--ui-borde)] p-2 mb-1">
                          <input type="text" className="ui-campo w-full" aria-label="Nombre del concepto" autoFocus value={tempConceptoText} onChange={e => setTempConceptoText(e.target.value)} placeholder="Nombre del concepto..." />
                          <button disabled={guardandoConcepto} onClick={() => handleUpdateConcepto(d.id)} className="ui-boton ui-boton-primario">
                            Guardar
                          </button>
                          <button disabled={guardandoConcepto} onClick={() => setEditandoConceptoId(null)} className="ui-boton ui-boton-secundario">
                            Cancelar
                          </button>
                        </div>
                      )}
                      {d.observaciones && editandoObsId !== d.id && (
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className="ui-estado-aviso rounded-md px-2 py-1 text-xs font-semibold break-words">
                            ⚠ {d.observaciones}
                          </span>
                          {currentUser?.rol === 'ADMINISTRADOR' && (
                            <button onClick={() => { setEditandoObsId(d.id); setTempObsText(d.observaciones || ''); }} type="button" className="ui-boton ui-boton-discreto recibos-accion-historial"><Pencil size={16} aria-hidden="true" /> Editar nota</button>
                          )}
                        </div>
                      )}
                      {!d.observaciones && editandoObsId !== d.id && currentUser?.rol === 'ADMINISTRADOR' && (
                        <button onClick={() => { setEditandoObsId(d.id); setTempObsText(''); }} className="mt-1 text-[10px] ui-texto-tenue hover:text-blue-600 underline">
                          + Agregar nota a concepto
                        </button>
                      )}
                      {editandoObsId === d.id && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--ui-borde)] p-2">
                          <input type="text" className="ui-campo w-full" aria-label="Nota del concepto" autoFocus value={tempObsText} onChange={e => setTempObsText(e.target.value)} placeholder="Ej: Pago ajustado manual..." />
                          <button disabled={guardandoObs} onClick={() => handleUpdateObs(d.id)} className="ui-boton ui-boton-primario">
                            Guardar
                          </button>
                          <button disabled={guardandoObs} onClick={() => setEditandoObsId(null)} className="ui-boton ui-boton-secundario">
                            Cancelar
                          </button>
                        </div>
                      )}
                      {d.indice_concepto_plan ? (
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="inline-block text-[10px] text-blue-600 bg-blue-50 dark:bg-blue-900/20 px-2 py-0.5 rounded-full font-semibold border border-blue-200 dark:border-blue-800">
                            Concepto #{d.indice_concepto_plan} (referencia histórica)
                          </span>
                          <button 
                             onClick={() => handleUnlinkDetail(d.id)}
                             className="text-red-500 hover:bg-red-50 rounded-full px-1.5 py-0.5 text-[10px] font-bold transition-colors"
                             title="Desvincular del Plan"
                          >
                             ✕
                          </button>
                          {reciboSeleccionado.estatus === 'ACTIVO'
                            && ['ADMINISTRADOR', 'COORDINADOR FINANCIERO'].includes(currentUser?.rol || '')
                            && <button type="button" onClick={() => setVincularDetalle(d)}
                              className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 hover:bg-blue-100">
                              Conciliar con plan
                            </button>}
                        </div>
                      ) : reciboSeleccionado.estatus === 'ACTIVO' ? (
                        <button onClick={() => setVincularDetalle(d)} className="mt-0.5 text-[10px] text-amber-600 bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 px-2 py-0.5 border border-amber-200 dark:border-amber-800 rounded-full font-bold transition-colors shadow-[var(--shadow-subtle)]">
                          + Vincular
                        </button>
                      ) : null}
                    </div>
                    <div className="text-right shrink-0 group">
                      <p className="text-[11px] ui-texto-tenue">${d.costo_unitario.toFixed(2)}</p>
                      <div className="flex items-center justify-end gap-1">
                        {currentUser?.rol === 'ADMINISTRADOR' && editandoSubtotalId !== d.id && (
                          <button onClick={() => { setEditandoSubtotalId(d.id); setTempSubtotalMonto(d.subtotal); }} type="button" className="ui-boton ui-boton-discreto !min-h-8 !px-2 !py-1" aria-label="Editar monto" title="Editar monto"><Pencil size={15} aria-hidden="true" /></button>
                        )}
                        <p className="text-sm font-semibold text-[#222222] dark:text-white">${d.subtotal.toFixed(2)}</p>
                      </div>
                      {editandoSubtotalId === d.id && (
                        <div className="mt-1 flex flex-col items-end gap-1 bg-blue-50/50 p-1.5 rounded border border-blue-200 shadow-inner min-w-[120px]">
                          <div className="flex items-center gap-1 w-full justify-end">
                            <span className="ui-texto-tenue font-bold text-xs">$</span>
                            <input type="number" className="text-xs w-full p-1 border border-blue-200 rounded outline-none focus:ring-1 focus:ring-blue-400 bg-white font-mono text-right" autoFocus value={tempSubtotalMonto} onChange={e => setTempSubtotalMonto(Number(e.target.value))} step="0.01" />
                          </div>
                          <div className="flex gap-1 justify-end w-full">
                            <button disabled={guardandoSubtotal} onClick={() => handleUpdateSubtotal(d.id, reciboSeleccionado!.id)} className="flex-1 text-[10px] bg-blue-600 text-white py-1 rounded font-bold hover:bg-blue-700 transition-colors shadow-[var(--shadow-subtle)]">
                              Guardar
                            </button>
                            <button disabled={guardandoSubtotal} onClick={() => setEditandoSubtotalId(null)} className="flex-1 text-[10px] bg-gray-200 text-[#45515e] py-1 rounded font-bold hover:bg-gray-300 transition-colors">
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              
              {/* Botón de añadir concepto extra */}
              {currentUser?.rol === 'ADMINISTRADOR' && reciboSeleccionado.estatus === 'ACTIVO' && (
                <div className="border-t border-[#f2f3f5] dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 p-3 flex justify-center">
                  {!isAddingConcept ? (
                    <button
                      onClick={() => setIsAddingConcept(true)}
                      className="text-xs font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors flex items-center gap-1 bg-blue-50 dark:bg-blue-900/20 px-4 py-2 rounded-[8px] border border-blue-100 dark:border-blue-900 shadow-[var(--shadow-subtle)] hover:shadow"
                    >
                      + Añadir Concepto Extra
                    </button>
                  ) : (
                    <div className="w-full bg-blue-50/50 dark:bg-blue-900/10 p-3 rounded-[13px] border border-blue-200 dark:border-blue-800 shadow-[var(--shadow-subtle)] flex flex-col gap-2">
                       <p className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase px-1 tracking-wider">Registrar Nuevo Concepto</p>
                       <div className="flex flex-col sm:flex-row gap-2">
                         <input 
                           type="text" 
                           autoFocus
                           className="flex-[2] text-xs p-2 border border-blue-200 dark:border-blue-700 rounded-[8px] outline-none focus:ring-2 focus:ring-blue-400 bg-white dark:bg-gray-900 dark:text-white" 
                           placeholder="Ej. Constancia de Estudio" 
                           value={newConceptoText} 
                           onChange={e => setNewConceptoText(e.target.value)} 
                         />
                         <div className="flex-1 flex items-center bg-white dark:bg-gray-900 border border-blue-200 dark:border-blue-700 rounded-[8px] overflow-hidden focus-within:ring-2 focus-within:ring-blue-400">
                           <span className="ui-texto-tenue font-bold text-xs pl-3">$</span>
                           <input 
                             type="number" 
                             className="text-xs w-full p-2 outline-none bg-transparent dark:text-white" 
                             placeholder="0.00" 
                             value={newConceptoMonto} 
                             onChange={e => setNewConceptoMonto(e.target.value ? Number(e.target.value) : '')} 
                             step="0.01" 
                           />
                         </div>
                       </div>
                       <div className="flex gap-2 justify-end mt-2">
                         <button disabled={guardandoNewConcept} onClick={() => setIsAddingConcept(false)} className="text-xs bg-gray-200 dark:bg-gray-700 text-[#45515e] dark:text-gray-300 px-4 py-1.5 rounded-[8px] font-bold hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors">
                           Cancelar
                         </button>
                         <button disabled={guardandoNewConcept} onClick={() => handleAddConcepto(reciboSeleccionado.id)} className="text-xs bg-blue-600 text-white px-5 py-1.5 rounded-[8px] font-bold hover:bg-blue-700 transition-colors shadow-[var(--shadow-subtle)] flex items-center gap-1">
                           {guardandoNewConcept ? 'Guardando...' : 'Guardar y Recalcular'}
                         </button>
                       </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Total */}
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 rounded-[13px] border border-emerald-200 dark:border-emerald-900/50 px-5 py-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">Valor Conceptos</p>
                  <p className="text-xs text-emerald-700/70 dark:text-emerald-400/70 mt-0.5">{(reciboSeleccionado.recibos_detalles || []).length} items</p>
                </div>
                <p className="text-xl font-bold text-[#45515e] dark:text-gray-300">${reciboSeleccionado.total.toFixed(2)}</p>
              </div>

              {(reciboSeleccionado.uso_saldo_a_favor || 0) > 0 && (
                <div className="flex items-center justify-between py-2 border-t border-emerald-200/50 dark:border-emerald-800/50">
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">Uso de Monedero</p>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">-${reciboSeleccionado.uso_saldo_a_favor!.toFixed(2)}</p>
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t-2 border-emerald-300 dark:border-emerald-700">
                <p className="text-xs font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-widest">TOTAL PAGADO EN CAJA</p>
                <p className="text-3xl font-black text-emerald-800 dark:text-emerald-300">${(reciboSeleccionado.total - (reciboSeleccionado.uso_saldo_a_favor || 0)).toFixed(2)}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center ui-texto-tenue min-h-96">
            <div className="w-16 h-16 bg-gray-100 dark:bg-[#1c2228] rounded-[20px] flex items-center justify-center mb-4">
              <Eye size={28} className="opacity-50" />
            </div>
            <p className="font-semibold text-sm">Selecciona un recibo</p>
            <p className="text-xs ui-texto-tenue mt-1">para ver sus detalles aquí</p>
          </div>
        )}
      </div>

      {/* Hidden PDF container */}
      <div aria-hidden="true" className="absolute left-[-9999px] top-0 pointer-events-none opacity-0 z-[-100]">
         {reciboSeleccionado && (
           <ReciboPlantillaPDF 
             ref={printRef}
             recibo={reciboSeleccionado}
             detalles={reciboSeleccionado.recibos_detalles || []}
             alumno={alumnos.find(a => a.id === reciboSeleccionado.alumno_id)}
             logoUrl={appConfig?.logoUrl}
             licenciaturasMetadata={catalogos?.licenciaturasMetadata}
           />
         )}
         
         {/* Rendering invisible nodes solo durante exportación masiva ZIP */}
         {zipExportRecibos.map((r) => (
            <div key={`export-${r.id}`} ref={(el) => { exportRefs.current[r.id] = el; }}>
               <ReciboPlantillaPDF 
                 recibo={r}
                 detalles={r.recibos_detalles || []}
                 alumno={r.alumno_id ? alumnosMap.get(r.alumno_id) : undefined}
                 logoUrl={appConfig?.logoUrl}
                 licenciaturasMetadata={catalogos?.licenciaturasMetadata}
               />
            </div>
         ))}
      </div>

      <ModalConfirmacion isOpen={massStatus.isOpen} title="Procesamiento masivo" type="info" wide
        busy={isProcessingMass} cancelText="Cerrar reporte"
        onCancel={() => setMassStatus({ ...massStatus, isOpen: false, results: [] })}
        message={<div className="space-y-3 text-left">
          <p role="status">{massStatus.msg}</p>
          {massStatus.results.length > 0 && !isProcessingMass && (
            <ul className="max-h-60 divide-y divide-[var(--ui-borde)] overflow-y-auto">
              {massStatus.results.map((resultado, indice) => (
                <li key={indice} className="flex flex-wrap items-start justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold">Folio {resultado.folio}</p>
                    <p className="break-words text-xs">{resultado.note}</p>
                  </div>
                  <span className={'rounded-full px-2 py-1 text-xs font-semibold ' + (resultado.status === 'Éxito' ? 'ui-estado-exito' : 'ui-estado-error')}>
                    {resultado.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>} />

      {importarVisible && (
        <ImportarRegistrosCSV
          alumnos={alumnos}
          activeCiclo={activeCiclo}
          ciclos={ciclos}
          onImport={() => {
            setImportarVisible(false);
            cargarRecibos();
            if (onDataRefresh) onDataRefresh();
          }}
          onClose={() => setImportarVisible(false)}
        />
      )}

      {/* Modal Vincular Múltiple */}
      {vincularDetalle && reciboSeleccionado && <ModalVinculacionFinanciera recibo={reciboSeleccionado} detalle={vincularDetalle}
        onClose={() => setVincularDetalle(null)}
        onVerPlan={onNavigateToPlan ? planId => onNavigateToPlan(reciboSeleccionado.alumno_id, String(reciboSeleccionado.folio), planId) : undefined}
        onApplied={async id => {
          const { data, error } = await supabase.from('recibos').select(SELECT_RECIBO_CON_DETALLES).eq('id', id).single();
          if (error) throw new Error(error.message);
          const crudo = {
            ...(data as any),
            recibos_detalles: Array.isArray((data as any)?.recibos_detalles) ? (data as any).recibos_detalles : [],
          } as ReciboPaginadoRaw;
          const actualizado = enriquecerRecibo(crudo);
          setReciboSeleccionado(actualizado);
          setRevisionDestinos(v => v+1);
          setRecibosRaw(prev => prev.map(r => r.id === id ? crudo : r));
        }} />}

      <ModalConfirmacion isOpen={confirmModal.isOpen} title={confirmModal.title}
        message={confirmModal.message} confirmText="Actualizar nota" cancelText="Regresar"
        type="info" onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })} />

      {facturarRecibo && <ModalConfirmacion isOpen title="Asentar factura" type="info"
        message={<div className="space-y-3 text-left">
          <p>Indica el folio fiscal o identificador de la factura del recibo R-{facturarRecibo.folio}.</p>
          <div>
            <label className="mb-1 block font-semibold" htmlFor="folio-fiscal-recibo">Folio fiscal</label>
            <input id="folio-fiscal-recibo" type="text" className="ui-campo w-full uppercase"
              placeholder="Ej. FAC-001" value={folioFiscalInput} onChange={e => setFolioFiscalInput(e.target.value)} />
          </div>
        </div>}
        confirmText="Guardar factura" confirmDisabled={!folioFiscalInput.trim()}
        onCancel={() => { setFacturarRecibo(null); setFolioFiscalInput(''); }}
        onConfirm={async () => {
          const folio = folioFiscalInput.trim().toUpperCase();
          if (!folio) return;
          const error = await updateReciboFactura(facturarRecibo.id, folio);
          if (error) throw new Error('No se pudo guardar la factura. ' + error);
          actualizarReciboEnVista(facturarRecibo.id, { estatus_factura: 'FACTURADO', folio_fiscal: folio });
          const alumnoAfectadoId = facturarRecibo.alumno_id;
          setFacturarRecibo(null);
          setFolioFiscalInput('');
          if (onDataRefresh && alumnoAfectadoId) {
            void onDataRefresh({ alumnoId: alumnoAfectadoId, actualizarPlanesAlumno: true });
          }
        }} />}

      {editingFormaPago && <ModalConfirmacion isOpen title="Modificar forma de pago" type="info"
        message={<div className="space-y-3 text-left">
          <p>Recibo R-{editingFormaPago.folio}</p>
          <div>
            <label className="mb-1 block font-semibold" htmlFor="editar-forma-recibo">Forma de pago</label>
            <select id="editar-forma-recibo" className="ui-campo w-full" value={formaPagoInput} onChange={e => setFormaPagoInput(e.target.value)}>
              <option value="">Selecciona una forma de pago</option>
              <option value="Depósito Bancario">Depósito Bancario</option>
              <option value="Transferencia bancaria">Transferencia bancaria</option>
              <option value="Tarjeta de Débito">Tarjeta de Débito</option>
              <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
              <option value="Efectivo">Efectivo</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold" htmlFor="editar-banco-recibo">Banco (opcional)</label>
            <input id="editar-banco-recibo" type="text" className="ui-campo w-full"
              placeholder="Ej. BBVA" value={bancoInput} onChange={e => setBancoInput(e.target.value)} />
          </div>
        </div>}
        confirmText="Guardar forma de pago" onCancel={() => setEditingFormaPago(null)}
        onConfirm={async () => {
          const cambios = { forma_pago: formaPagoInput, banco: bancoInput || 'NO APLICA' };
          const { error } = await supabase.from('recibos').update(cambios).eq('id', editingFormaPago.id);
          if (error) throw new Error('No se pudo guardar la forma de pago. ' + error.message);
          actualizarReciboEnVista(editingFormaPago.id, cambios);
          setEditingFormaPago(null);
        }} />}

      {editingFechaPago && <ModalConfirmacion isOpen title="Modificar fecha de pago" type="info"
        message={<div className="space-y-3 text-left">
          <p>Recibo R-{editingFechaPago.folio}</p>
          <div>
            <label className="mb-1 block font-semibold" htmlFor="editar-fecha-recibo">Fecha de pago</label>
            <input id="editar-fecha-recibo" type="date" className="ui-campo w-full" value={fechaPagoInput} onChange={e => setFechaPagoInput(e.target.value)} />
          </div>
        </div>}
        confirmText="Guardar fecha" onCancel={() => setEditingFechaPago(null)}
        onConfirm={async () => {
          const cambios = { fecha_pago: fechaPagoInput };
          const { error } = await supabase.from('recibos').update(cambios).eq('id', editingFechaPago.id);
          if (error) throw new Error('No se pudo guardar la fecha de pago. ' + error.message);
          actualizarReciboEnVista(editingFechaPago.id, cambios);
          setEditingFechaPago(null);
        }} />}

      {/* Modal de Confirmación del Sistema */}
      <ModalConfirmacion {...systemConfirmModal} />

    </div>
  );
}
