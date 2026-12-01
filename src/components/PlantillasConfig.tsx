import SelectorBusqueda from './ui/SelectorBusqueda';
import Buscador from './ui/Buscador';
import React, { useState } from 'react';
import { ArrowLeft, Plus, Save, X, Trash2, Copy, Loader2, CheckCircle, AlertCircle, BookOpen } from 'lucide-react';
import { savePlantilla, deletePlantilla } from '../lib/supabase';
import { PlantillaPlan } from '../types';
import { toInputDate } from '../utils';
import { useAppStore } from '../store/useAppStore';
import { useCicloModulo } from '../hooks/useCicloModulo';
import ModalConfirmacion, { ModalConfirmacionProps } from './ui/ModalConfirmacion';
import { cicloVisiblePlanPago, validarCicloPlanPago } from '../utils/cicloPlanPago';

interface PlantillasConfigProps {
  onBack: () => void;
}

export default function PlantillasConfig({ onBack }: PlantillasConfigProps) {
  const { plantillas, ciclos, catalogos, setPlantillas: onSave, currentUser, activeCicloId } = useAppStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [cicloFiltroId, setCicloFiltroId] = useCicloModulo('plantillas-pago', ciclos, activeCicloId,
    currentUser?.id, { todos: true });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<PlantillaPlan>>({});
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', msg: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<ModalConfirmacionProps>({ isOpen: false, title: '', message: '', onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })) });

  const showNotification = (type: 'success' | 'error', msg: string) => {
    setNotification({ type, msg });
    setTimeout(() => setNotification(null), 3000);
  };

  const filteredPlantillas = plantillas.filter(p =>
    (cicloFiltroId === 'TODOS' || p.ciclo_id === cicloFiltroId)
    && (p.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.descripcion && p.descripcion.toLowerCase().includes(searchTerm.toLowerCase())))
  );

  const getCicloName = (id: string | null) => {
    const ciclo = ciclos.find(c => c.id === id);
    return ciclo ? `${ciclo.nombre} · ${ciclo.tipo_periodo || 'Sin periodicidad'}` : 'Sin ciclo';
  };

  const handleAddNew = () => {
    const cicloSeleccionado = ciclos.find(ciclo => ciclo.id === cicloFiltroId);
    const tipoInicial = cicloSeleccionado?.tipo_periodo === 'Semestral' ? 'Semestral' : 'Cuatrimestral';
    setEditingId('new');
    setEditForm({
      nombre: '',
      ciclo_id: cicloSeleccionado?.id || cicloVisiblePlanPago(ciclos, tipoInicial, null, null)?.id || null,
      tipo_plan: tipoInicial,
      activo: true,
      descripcion: ''
    });
  };

  const handleEdit = (plantilla: PlantillaPlan) => {
    setEditingId(plantilla.id);
    setEditForm(plantilla);
  };

  const handleDuplicate = async (plantilla: PlantillaPlan) => {
    const errorCiclo = plantilla.ciclo_id
      ? validarCicloPlanPago(ciclos.find(ciclo => ciclo.id === plantilla.ciclo_id), plantilla.tipo_plan) : null;
    if (errorCiclo) { showNotification('error', errorCiclo); return; }
    setSaving(true);
    const newPlantilla: PlantillaPlan = {
      ...plantilla,
      id: crypto.randomUUID(),
      nombre: `${plantilla.nombre} (Copia)`
    };
    
    const error = await savePlantilla(newPlantilla);
    if (error) {
      showNotification('error', `Error al duplicar: ${error}`);
    } else {
      showNotification('success', 'Plantilla duplicada.');
      onSave([...plantillas, newPlantilla]);
    }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Eliminar Plantilla',
      message: '¿Estás seguro de eliminar esta plantilla?',
      type: 'danger',
      onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        setSaving(true);
        const error = await deletePlantilla(id);
        if (error) {
          showNotification('error', `Error al eliminar: ${error}`);
        } else {
          showNotification('success', 'Plantilla eliminada.');
          onSave(plantillas.filter(p => p.id !== id));
        }
        setSaving(false);
      }
    });
  };

  const handleSave = async () => {
    if (!editForm.nombre) {
      showNotification('error', 'El nombre es obligatorio');
      return;
    }
    if (editForm.ciclo_id) {
      const errorCiclo = validarCicloPlanPago(ciclos.find(ciclo => ciclo.id === editForm.ciclo_id), editForm.tipo_plan);
      if (errorCiclo) { showNotification('error', errorCiclo); return; }
    }

    setSaving(true);
    let plantillaToSave: PlantillaPlan;
    let updatedPlantillas: PlantillaPlan[];

    if (editingId === 'new') {
      plantillaToSave = {
        ...editForm,
        id: crypto.randomUUID(),
        nombre: editForm.nombre!,
        ciclo_id: editForm.ciclo_id || null,
        tipo_plan: editForm.tipo_plan || 'Cuatrimestral',
        activo: editForm.activo !== undefined ? editForm.activo : true,
      } as PlantillaPlan;
      updatedPlantillas = [...plantillas, plantillaToSave];
    } else {
      plantillaToSave = { ...plantillas.find(p => p.id === editingId)!, ...editForm } as PlantillaPlan;
      updatedPlantillas = plantillas.map(p => p.id === editingId ? plantillaToSave : p);
    }

    const err = await savePlantilla(plantillaToSave);
    if (err) {
      showNotification('error', `Error al guardar: ${err}`);
      setSaving(false);
      return;
    }

    onSave(updatedPlantillas);
    setEditingId(null);
    setSaving(false);
    showNotification('success', 'Plantilla guardada correctamente');
  };

  const renderSlotInput = (num: number) => {
    const conceptoKey = `concepto_${num}` as keyof PlantillaPlan;
    const fechaKey = `fecha_${num}` as keyof PlantillaPlan;
    const cantidadKey = `cantidad_${num}` as keyof PlantillaPlan;
    const concepto = String(editForm[conceptoKey] || '');
    const opcionesConcepto = [...new Set([...(catalogos.conceptos || []), concepto].filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es-MX'));


    return (
      <div key={`input_${num}`} className="mb-2 grid grid-cols-2 gap-2 rounded-lg bg-[var(--ui-suave)] p-2 sm:grid-cols-[minmax(0,2fr)_minmax(8.25rem,1.4fr)_minmax(5rem,1fr)]">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label htmlFor={`plantilla-concepto-${num}`} className="mb-1 block text-xs font-semibold">Concepto {num}</label>
          <SelectorBusqueda id={`plantilla-concepto-${num}`} etiqueta={`Concepto del pago ${num}`}
            value={concepto} opciones={[
              { value: '', label: 'Sin concepto' },
              ...opcionesConcepto.map(valor => ({ value: valor, label: valor })),
            ]} onChange={valor => setEditForm(actual => ({ ...actual, [conceptoKey]: valor }))} />
        </div>
        <label className="min-w-0 text-xs font-semibold">Fecha límite
          <input type="date" aria-label={`Fecha límite del pago ${num}`} className="ui-campo mt-1 w-full min-w-0 px-1.5"
            value={toInputDate(editForm[fechaKey] as string)} onChange={e => setEditForm({ ...editForm, [fechaKey]: e.target.value })} />
        </label>
        <label className="min-w-0 text-xs font-semibold">Importe ($)
          <input type="number" aria-label={`Importe del pago ${num}`} className="ui-campo mt-1 w-full text-right tabular-nums"
            value={editForm[cantidadKey] as number || ''} onChange={e => setEditForm({ ...editForm, [cantidadKey]: Number(e.target.value) })} />
        </label>
      </div>
    );
  };

  const renderForm = () => (
    <div className="bg-white dark:bg-gray-900 p-6 rounded-[20px] shadow-[var(--shadow-subtle)] border border-[#e5e7eb] dark:border-gray-800 mb-8 transition-colors">
      <h3 className="ui-seccion mb-4">{editingId === 'new' ? 'Nueva plantilla' : 'Editar plantilla'}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="col-span-2">
          <label htmlFor="plantilla-nombre" className="mb-1 block text-sm font-semibold">Nombre de la plantilla *</label>
          <input id="plantilla-nombre" type="text" className="ui-campo w-full"
            value={editForm.nombre || ''} onChange={e => setEditForm({ ...editForm, nombre: e.target.value })} />
        </div>
        <div>
          <label htmlFor="plantilla-ciclo" className="mb-1 block text-sm font-semibold">Ciclo asociado</label>
          <select id="plantilla-ciclo" className="ui-campo w-full"
            value={editForm.ciclo_id || ''} onChange={e => setEditForm({ ...editForm, ciclo_id: e.target.value || null })}>
            <option value="">(Ninguno)</option>
            {ciclos.map(c => <option key={c.id} value={c.id}>{c.nombre} · {c.tipo_periodo || 'Sin periodicidad'}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="plantilla-tipo" className="mb-1 block text-sm font-semibold">Tipo de plan</label>
          <select id="plantilla-tipo" className="ui-campo w-full"
            value={editForm.tipo_plan || 'Cuatrimestral'} onChange={e => setEditForm({ ...editForm, tipo_plan: e.target.value as any })}>
            <option value="Cuatrimestral">Cuatrimestral</option>
            <option value="Semestral">Semestral</option>
            <option value="Titulación">Titulación</option>
            <option value="Especialidad Completa">Especialidad Completa</option>
            <option value="Especialidad Cuatrimestral">Especialidad Cuatrimestral</option>
          </select>
        </div>
        <div className="col-span-full">
          <label htmlFor="plantilla-desc" className="mb-1 block text-sm font-semibold">Descripción (opcional)</label>
          <input id="plantilla-desc" type="text" className="ui-campo w-full"
            value={editForm.descripcion || ''} onChange={e => setEditForm({ ...editForm, descripcion: e.target.value })} />
        </div>
        <div className="col-span-full flex items-center gap-2">
          <input type="checkbox" id="activo" checked={editForm.activo !== false} onChange={e => setEditForm({ ...editForm, activo: e.target.checked })} />
          <label htmlFor="activo" className="text-sm text-[#45515e] dark:text-gray-300">Plantilla activa (visible al crear planes)</label>
        </div>
      </div>

      <div className="border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] rounded-[13px] overflow-hidden mb-6">
        <div className="bg-[#f2f3f5] dark:bg-[#1c2228] px-4 py-2 border-b border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)]"><span className="font-semibold text-[#45515e] dark:text-gray-300 text-sm">Configuración de pagos</span></div>
        <div className="p-4 bg-white dark:bg-gray-900 grid grid-cols-1 xl:grid-cols-2 gap-x-5 gap-y-3">
          <div>
            {[1, 2, 3, 4, 5].map(n => renderSlotInput(n))}
          </div>
          <div>
            {[6, 7, 8, 9, 10].map(n => renderSlotInput(n))}
          </div>
          <div>
            {[11, 12, 13, 14, 15, 16, 17, 18].map(n => renderSlotInput(n))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-[#f2f3f5] dark:border-gray-800">
        <button onClick={() => setEditingId(null)} disabled={saving} className="ui-boton ui-boton-secundario">
          Cancelar
        </button>
        <button onClick={handleSave} disabled={saving} className="ui-boton ui-boton-primario">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Guardar plantilla
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f2f3f5] dark:bg-gray-950 p-8 font-sans transition-colors duration-300">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <button onClick={onBack} className="flex flex-shrink-0 items-center gap-2 text-[#45515e] dark:text-[#8e8e93] hover:text-black dark:hover:text-white font-bold transition-colors">
            <ArrowLeft size={20} /> Volver al inicio
          </button>

          <Buscador className="w-full max-w-lg flex-1" etiqueta="Buscar plantilla"
            placeholder="Nombre de la plantilla…" valor={searchTerm} onChange={setSearchTerm}/>

          <button onClick={handleAddNew} disabled={editingId !== null || saving}
            className="flex flex-shrink-0 items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-[13px] text-sm font-medium shadow-[var(--shadow-subtle)] active:scale-95 transition-all disabled:opacity-50">
            <Plus size={18} /> Nueva plantilla
          </button>
        </div>

        <label className="mb-5 block max-w-xs text-xs font-bold text-slate-600 dark:text-slate-300">
          Ciclo de las plantillas
          <select value={cicloFiltroId} onChange={event => setCicloFiltroId(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#1c2228] dark:text-white">
            <option value="TODOS">Todos los ciclos</option>
            {[...ciclos].sort((a, b) => b.nombre.localeCompare(a.nombre, 'es-MX', { numeric: true })
              || (a.tipo_periodo || '').localeCompare(b.tipo_periodo || '', 'es-MX')).map(ciclo =>
              <option key={ciclo.id} value={ciclo.id}>{ciclo.nombre} · {ciclo.tipo_periodo || 'Sin periodicidad'}</option>)}
          </select>
        </label>

        {notification && (
          <div className={`mb-6 flex items-center gap-2 px-4 py-3 rounded-[13px] border font-medium text-sm shadow-[var(--shadow-subtle)]
            ${notification.type === 'success' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            {notification.msg}
          </div>
        )}

        {editingId && renderForm()}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredPlantillas.map(plantilla => (
            <div key={plantilla.id} className="bg-white dark:bg-gray-900 rounded-[20px] shadow-[var(--shadow-subtle)] border border-[#e5e7eb] dark:border-gray-800 p-5 flex flex-col transition-shadow hover:shadow-md">
              <div className="flex justify-between items-start mb-3 border-b border-[#f2f3f5] dark:border-gray-800 pb-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-[13px] ${plantilla.activo ? 'bg-blue-50 text-blue-600' : 'bg-gray-100 ui-texto-secundario'}`}>
                    <BookOpen size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-[#222222] dark:text-gray-100 leading-tight">{plantilla.nombre}</h3>
                    <p className="text-xs ui-texto-secundario mt-0.5">{getCicloName(plantilla.ciclo_id)} · {plantilla.tipo_plan}</p>
                  </div>
                </div>
                {!plantilla.activo && <span className="bg-gray-100 text-[#45515e] text-[10px] uppercase font-bold px-2 py-0.5 rounded">Inactiva</span>}
              </div>

              {plantilla.descripcion && <p className="text-sm text-[#45515e] flex-1 mb-4 italic">{plantilla.descripcion}</p>}
              {!plantilla.descripcion && <div className="flex-1"></div>}

              <div className="flex flex-wrap gap-2 text-xs ui-texto-secundario font-medium mb-4">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].filter(i => plantilla[`concepto_${i}` as keyof PlantillaPlan]).length > 0
                  ? <span className="bg-[#f2f3f5] border border-[#e5e7eb] px-2 py-1 rounded">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].filter(i => plantilla[`concepto_${i}` as keyof PlantillaPlan]).length} conceptos configurados
                    </span>
                  : <span className="bg-yellow-50 text-yellow-700 border border-yellow-200 px-2 py-1 rounded">Sin conceptos</span>
                }
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#f2f3f5] dark:border-gray-800">
                <button onClick={() => handleEdit(plantilla)} className="flex-1 border border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] text-[#45515e] dark:text-gray-300 hover:bg-[#f2f3f5] dark:hover:bg-[#1c2228] py-1.5 rounded-[8px] text-sm font-medium transition-colors">
                  Editar
                </button>
                <button onClick={() => handleDuplicate(plantilla)} title="Duplicar" className="p-1.5 ui-texto-secundario hover:text-blue-600 hover:bg-[rgba(0,0,0,0.03)] rounded-[8px] transition-colors">
                  <Copy size={18} />
                </button>
                <button onClick={() => handleDelete(plantilla.id)} title="Eliminar" className="p-1.5 ui-texto-secundario hover:text-red-600 hover:bg-red-50 rounded-[8px] transition-colors">
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          ))}

          {filteredPlantillas.length === 0 && (
             <div className="col-span-full py-20 text-center bg-white dark:bg-gray-900 rounded-[20px] border border-dashed border-gray-300 dark:border-[rgba(255,255,255,0.08)] transition-colors">
              <BookOpen size={48} className="mx-auto text-gray-300 dark:text-[#45515e] mb-4" />
              <p className="ui-texto-secundario font-medium">No se encontraron plantillas de planes.</p>
              <p className="text-sm ui-texto-secundario mt-1">Crea una nueva plantilla para usarla al generar cobros rápidos.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
