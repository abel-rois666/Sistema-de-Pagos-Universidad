import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
    ArrowLeft, Plus, Edit2, Save, X, Trash2,
    Tag, GraduationCap, Award, Percent, CheckCircle, XCircle, Loader2, Clock, Activity, Briefcase
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CatalogoItem, CatalogoTipo } from '../types';
import { useAppStore } from '../store/useAppStore';
import ModalConfirmacion, { ModalConfirmacionProps } from './ui/ModalConfirmacion';

interface CatalogosConfigProps {
    onBack: () => void;
}

type TabKey = 'concepto' | 'licenciatura' | 'beca_tipo' | 'beca_porcentaje' | 'grado' | 'turno' | 'estatus_alumno' | 'empresa_ss' | 'modalidad_titulacion' | 'observacion_plan';
const CONCEPTOS_POR_PAGINA = 20;

const TAB_CONFIG: { key: TabKey; label: string; icon: React.ReactNode; color: string; bgColor: string; borderColor: string }[] = [
    { key: 'concepto', label: 'Conceptos', icon: <Tag size={16} />, color: 'text-blue-700', bgColor: 'bg-blue-50', borderColor: 'border-blue-200' },
    { key: 'licenciatura', label: 'Licenciaturas', icon: <GraduationCap size={16} />, color: 'text-[#1456f0]', bgColor: 'bg-indigo-50', borderColor: 'border-indigo-200' },
    { key: 'grado', label: 'Grados', icon: <GraduationCap size={16} />, color: 'text-cyan-700', bgColor: 'bg-cyan-50', borderColor: 'border-cyan-200' },
    { key: 'turno', label: 'Turnos', icon: <Clock size={16} />, color: 'text-amber-700', bgColor: 'bg-amber-50', borderColor: 'border-amber-200' },
    { key: 'estatus_alumno', label: 'Estatus Alumno', icon: <Activity size={16} />, color: 'text-rose-700', bgColor: 'bg-rose-50', borderColor: 'border-rose-200' },
    { key: 'beca_tipo', label: 'Tipos Beca', icon: <Award size={16} />, color: 'text-emerald-700', bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200' },
    { key: 'beca_porcentaje', label: '% Beca', icon: <Percent size={16} />, color: 'text-violet-700', bgColor: 'bg-violet-50', borderColor: 'border-violet-200' },
    { key: 'empresa_ss', label: 'Empresas SS', icon: <Briefcase size={16} />, color: 'text-purple-700', bgColor: 'bg-purple-50', borderColor: 'border-purple-200' },
    { key: 'modalidad_titulacion', label: 'Modalidades Titulación', icon: <GraduationCap size={16} />, color: 'text-indigo-700', bgColor: 'bg-indigo-50', borderColor: 'border-indigo-200' },
    { key: 'observacion_plan', label: 'Obs. Plan', icon: <Tag size={16} />, color: 'text-slate-700', bgColor: 'bg-slate-50', borderColor: 'border-slate-200' },
];

export default function CatalogosConfig({ onBack }: CatalogosConfigProps) {
    const { catalogoItems: items, setCatalogoItems: setItems } = useAppStore();
    const [activeTab, setActiveTab] = useState<TabKey>('concepto');
    const [paginaConceptos, setPaginaConceptos] = useState(1);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editValue, setEditValue] = useState('');
    const [editMetaTipoAcademico, setEditMetaTipoAcademico] = useState<'LICENCIATURA' | 'ESPECIALIDAD'>('LICENCIATURA');
    const [editMetaTipoPeriodo, setEditMetaTipoPeriodo] = useState<'CUATRIMESTRAL' | 'SEMESTRAL'>('CUATRIMESTRAL');
    const [editMetaRvoe, setEditMetaRvoe] = useState('');
    const [editMetaRvoeFecha, setEditMetaRvoeFecha] = useState('');
    const [newValue, setNewValue] = useState('');
    const [newMetaTipoAcademico, setNewMetaTipoAcademico] = useState<'LICENCIATURA' | 'ESPECIALIDAD'>('LICENCIATURA');
    const [newMetaTipoPeriodo, setNewMetaTipoPeriodo] = useState<'CUATRIMESTRAL' | 'SEMESTRAL'>('CUATRIMESTRAL');
    const [newMetaRvoe, setNewMetaRvoe] = useState('');
    const [newMetaRvoeFecha, setNewMetaRvoeFecha] = useState('');
    const [saving, setSaving] = useState(false);
    const [confirmModal, setConfirmModal] = useState<ModalConfirmacionProps>({ isOpen: false, title: '', message: '', onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })) });
    const [importingInfo, setImportingInfo] = useState<{ total: number; skipped: number } | null>(null);
    const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info'; msg: string } | null>(null);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    // ── Formateador de fecha RVOE: "2002-02-18" → "18 de febrero de 2002" ──
    const MESES_ES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
    const formatFechaRvoe = (iso: string): string => {
        if (!iso) return '';
        const [y, m, d] = iso.split('-').map(Number);
        if (!y || !m || !d) return iso;
        return `${d} de ${MESES_ES[m - 1]} de ${y}`;
    };

    const showNotification = (type: 'success' | 'error' | 'info', msg: string) => {
        setNotification({ type, msg });
        setTimeout(() => setNotification(null), 3000);
    };

    const filteredItems = items
        .filter(i => i.tipo === activeTab)
        .sort((a, b) => a.orden - b.orden);
    const paginarConceptos = activeTab === 'concepto';
    const paginasConceptos = Math.max(1, Math.ceil(filteredItems.length / CONCEPTOS_POR_PAGINA));
    const paginaVisible = Math.min(paginaConceptos, paginasConceptos);
    const inicioVisible = paginarConceptos ? (paginaVisible - 1) * CONCEPTOS_POR_PAGINA : 0;
    const filasVisibles = paginarConceptos ? filteredItems.slice(inicioVisible, inicioVisible + CONCEPTOS_POR_PAGINA) : filteredItems;

    useEffect(() => {
        if (paginarConceptos && paginaConceptos > paginasConceptos) setPaginaConceptos(paginasConceptos);
    }, [paginarConceptos, paginaConceptos, paginasConceptos]);

    const activeConfig = TAB_CONFIG.find(t => t.key === activeTab)!;

    // ──────────────── CRUD ────────────────
    const handleAdd = async () => {
        const val = newValue.trim().toUpperCase();
        if (!val) return;
        if (filteredItems.some(i => i.valor === val)) {
            showNotification('error', 'Ya existe ese valor en el catálogo.');
            return;
        }

        setSaving(true);
        const maxOrden = filteredItems.reduce((m, i) => Math.max(m, i.orden), 0);
        const tempId = `temp_${Date.now()}`;

        // Construir metadata solo para licenciaturas
        const metadata = activeTab === 'licenciatura'
            ? { tipo_academico: newMetaTipoAcademico, tipo_periodo: newMetaTipoPeriodo, rvoe: newMetaRvoe.trim() || undefined, rvoe_fecha: newMetaRvoeFecha || undefined }
            : null;

        const newItem: CatalogoItem = {
            id: tempId,
            tipo: activeTab as CatalogoTipo,
            valor: val,
            orden: maxOrden + 1,
            activo: true,
            metadata,
        };

        try {
            const { data, error } = await supabase
                .from('catalogos')
                .insert({ tipo: activeTab, valor: val, orden: maxOrden + 1, activo: true, metadata })
                .select()
                .single();

            const saved = error ? newItem : { ...newItem, id: data.id };
            if (error) console.warn('Supabase insert error, using local:', error.message);

            const updated = [...items, saved];
            setItems(updated);
            setNewValue('');
            setNewMetaRvoe('');
            setNewMetaRvoeFecha('');
            showNotification('success', `"${val}" agregado correctamente.`);
        } catch {
            const updated = [...items, newItem];
            setItems(updated);
            setNewValue('');
            showNotification('success', `"${val}" agregado (modo local).`);
        } finally {
            setSaving(false);
        }
    };

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setSaving(true);
        setImportingInfo(null);
        
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const text = event.target?.result as string;
                // Parse lines, strip quotes and whitespace
                let lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
                lines = lines.map(l => l.replace(/^["']|["']$/g, '').trim().toUpperCase()).filter(l => l);
                
                // Ignorar posible cabecera si coincide con el nombre del tab
                if (lines.length > 0 && (lines[0] === 'CONCEPTO' || lines[0] === 'VALOR' || lines[0] === activeTab.toUpperCase())) {
                    lines.shift();
                }

                // Deduplicate within the file itself
                const uniqueNewValues = Array.from(new Set(lines));
                
                // Compare with existing
                const existingValues = new Set(filteredItems.map(i => i.valor));
                const valuesToInsert = uniqueNewValues.filter(val => !existingValues.has(val));
                const skipped = uniqueNewValues.length - valuesToInsert.length;

                if (valuesToInsert.length === 0) {
                    showNotification('info', `No hubo elementos nuevos por importar. Se saltaron ${skipped} duplicados.`);
                    setSaving(false);
                    return;
                }

                const maxOrden = filteredItems.reduce((m, i) => Math.max(m, i.orden), 0);
                const toInsert = valuesToInsert.map((val, idx) => ({
                    tipo: activeTab as CatalogoTipo,
                    valor: val,
                    orden: maxOrden + 1 + idx,
                    activo: true
                }));

                const { data, error } = await supabase
                    .from('catalogos')
                    .insert(toInsert)
                    .select();

                if (error) {
                    throw new Error(error.message);
                }

                // Add to local state
                if (data && data.length > 0) {
                    const updated = [...items, ...data];
                    setItems(updated);
                    setImportingInfo({ total: data.length, skipped });
                    showNotification('success', `Se importaron ${data.length} elementos exitosamente.`);
                }

            } catch (err: any) {
                console.error("Error CSV:", err);
                showNotification('error', `Error al importar: ${err.message || 'Error desconocido'}`);
            } finally {
                setSaving(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
        };
        reader.readAsText(file, 'UTF-8');
    };

    const handleEdit = (item: CatalogoItem) => {
        setEditingId(item.id);
        setEditValue(item.valor);
        if (item.tipo === 'licenciatura' && item.metadata) {
            setEditMetaTipoAcademico(item.metadata.tipo_academico || 'LICENCIATURA');
            setEditMetaTipoPeriodo(item.metadata.tipo_periodo || 'CUATRIMESTRAL');
            setEditMetaRvoe(item.metadata.rvoe || '');
            setEditMetaRvoeFecha(item.metadata.rvoe_fecha || '');
        } else {
            setEditMetaTipoAcademico('LICENCIATURA');
            setEditMetaTipoPeriodo('CUATRIMESTRAL');
            setEditMetaRvoe('');
            setEditMetaRvoeFecha('');
        }
    };

    const handleSaveEdit = async (item: CatalogoItem) => {
        const val = editValue.trim().toUpperCase();
        if (!val) return;
        setSaving(true);

        const metadata = item.tipo === 'licenciatura'
            ? { tipo_academico: editMetaTipoAcademico, tipo_periodo: editMetaTipoPeriodo, rvoe: editMetaRvoe.trim() || undefined, rvoe_fecha: editMetaRvoeFecha || undefined }
            : item.metadata;

        try {
            const { error } = await supabase
                .from('catalogos')
                .update({ valor: val, metadata })
                .eq('id', item.id);
            if (error) console.warn('Supabase update error:', error.message);
        } catch { /* local fallback */ }

        const updated = items.map(i => i.id === item.id ? { ...i, valor: val, metadata } : i);
        setItems(updated);
        setEditingId(null);
        setSaving(false);
        showNotification('success', 'Cambio guardado.');
    };

    const handleToggleActivo = async (item: CatalogoItem) => {
        const newActivo = !item.activo;
        try {
            const { error } = await supabase
                .from('catalogos')
                .update({ activo: newActivo })
                .eq('id', item.id);
            if (error) console.warn('Supabase toggle error:', error.message);
        } catch { /* local fallback */ }

        const updated = items.map(i => i.id === item.id ? { ...i, activo: newActivo } : i);
        setItems(updated);
    };

    const handleDelete = async (item: CatalogoItem) => {
        setConfirmModal({
            isOpen: true,
            title: 'Eliminar Catálogo',
            message: `¿Eliminar "${item.valor}" del catálogo? Esta acción no se puede deshacer.`,
            type: 'danger',
            onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
            onConfirm: async () => {
                setConfirmModal(prev => ({ ...prev, isOpen: false }));
                setSaving(true);
                try {
                    const { error } = await supabase
                        .from('catalogos')
                        .delete()
                        .eq('id', item.id);
                    if (error) console.warn('Supabase delete error:', error.message);
                } catch { /* local fallback */ }

                const updated = items.filter(i => i.id !== item.id);
                setItems(updated);
                
                // Show temporary toast inside modal wrapper
                const modalWrapper = document.getElementById('catalogo-modal-content');
                if (modalWrapper) {
                    const t = document.createElement('div');
                    t.className = 'absolute top-4 right-4 bg-green-500 text-white px-4 py-2 rounded-lg text-sm shadow-lg animate-fade-in-up';
                    t.textContent = 'Eliminado exitosamente';
                    modalWrapper.appendChild(t);
                    setTimeout(() => t.remove(), 2000);
                }
                
                setSaving(false);
            }
        });
    };

    // ──────────────── RENDER ────────────────
    return (
        <div className="min-h-screen bg-[#f2f3f5] dark:bg-gray-950 p-6 font-sans transition-colors duration-300">
            <div className="max-w-4xl mx-auto">

                {/* Header */}
                <div className="flex items-center justify-between mb-8">
                    <button
                        onClick={onBack}
                        className="flex items-center gap-2 text-[#45515e] dark:text-[#8e8e93] hover:text-black dark:hover:text-white font-bold transition-colors"
                    >
                        <ArrowLeft size={20} /> Volver al Inicio
                    </button>
                    <div className="text-right">
                        <h1 className="text-2xl font-semibold text-[#222222] dark:text-gray-100">Catálogos de Configuración</h1>
                        <p className="text-sm ui-texto-secundario">Gestiona las opciones predefinidas del sistema</p>
                    </div>
                </div>

                {/* Notification toast */}
                {notification && (
                    <div className={`mb-4 flex items-center gap-2 px-4 py-3 rounded-[13px] text-sm font-semibold shadow-[var(--shadow-subtle)]
            ${notification.type === 'success'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : notification.type === 'info' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-red-50 text-red-700 border border-red-200'}`}
                    >
                        {notification.type === 'success' ? <CheckCircle size={16} /> : notification.type === 'info' ? <Loader2 size={16} /> : <XCircle size={16} />}
                        {notification.msg}
                    </div>
                )}

                {/* Tabs */}
                <div className="flex flex-wrap gap-2 mb-6">
                    {TAB_CONFIG.map(tab => (
                        <button
                            key={tab.key}
                            onClick={() => { setActiveTab(tab.key); setEditingId(null); setNewValue(''); }}
                            className={`flex items-center gap-2 px-4 py-2 rounded-[13px] font-semibold text-sm border transition-all
                ${activeTab === tab.key
                                    ? `${tab.bgColor} ${tab.color} ${tab.borderColor} shadow-[var(--shadow-subtle)]`
                                    : 'bg-white dark:bg-gray-900 ui-texto-secundario border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] hover:bg-[#f2f3f5] dark:hover:bg-[#1c2228]'}`}
                        >
                            {tab.icon}
                            {tab.label}
                            <span className={`ml-1 text-xs px-1.5 py-0.5 rounded-full font-bold
                ${activeTab === tab.key ? 'bg-white/60 dark:bg-black/20' : 'bg-gray-100 dark:bg-gray-700 dark:text-gray-300'}`}>
                                {items.filter(i => i.tipo === tab.key && i.activo).length}
                            </span>
                        </button>
                    ))}
                </div>

                {/* Card */}
                <div className="bg-white dark:bg-gray-900 rounded-[20px] border border-[#e5e7eb] dark:border-gray-800 shadow-[var(--shadow-subtle)] overflow-hidden transition-colors">

                    {/* Card header */}
                    <div className={`px-6 py-4 border-b flex items-center gap-3 ${activeConfig.bgColor} ${activeConfig.borderColor} border-b`}>
                        <span className={activeConfig.color}>{activeConfig.icon}</span>
                        <div>
                            <h2 className={`font-bold text-base ${activeConfig.color}`}>{activeConfig.label}</h2>
                            <p className="text-xs ui-texto-secundario">
                                {filteredItems.filter(i => i.activo).length} activos · {filteredItems.filter(i => !i.activo).length} inactivos
                            </p>
                        </div>
                    </div>

                    {/* Add new row */}
                    <div className="px-6 py-4 border-b border-[#f2f3f5] dark:border-gray-800 bg-[#f2f3f5] dark:bg-gray-800/50 flex flex-col gap-3">
                        <div className="flex gap-3 items-center flex-wrap">
                            <input
                                type="text"
                                value={newValue}
                                onChange={e => setNewValue(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleAdd()}
                                placeholder={`Nuevo valor para ${activeConfig.label.toLowerCase()}...`}
                                aria-label={`Nuevo valor para ${activeConfig.label.toLowerCase()}`} className="ui-campo w-full max-w-md flex-1 basis-48 uppercase placeholder:normal-case"
                            />
                            <button
                                onClick={handleAdd}
                                disabled={!newValue.trim() || saving}
                                className="ui-boton ui-boton-primario"
                            >
                                {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                                Agregar
                            </button>
                            
                            <div className="w-px h-8 bg-gray-300 mx-2 hidden sm:block"></div>
                            
                            <input 
                                type="file" 
                                accept=".csv" 
                                className="hidden" 
                                ref={fileInputRef}
                                onChange={handleImportCSV} 
                            />
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                disabled={saving}
                                className="ui-boton ui-boton-secundario"
                            >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path></svg>
                                Importar CSV
                            </button>
                        </div>
                        {/* Selectores extra SOLO para Licenciaturas */}
                        {activeTab === 'licenciatura' && (
                            <div className="flex flex-wrap gap-3 items-center pt-2 border-t border-[#e5e7eb]">
                                <span className="text-xs font-semibold ui-texto-secundario uppercase tracking-wider">Atributos:</span>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <label className="text-xs ui-texto-secundario font-semibold">Tipo académico:</label>
                                    <select
                                        aria-label="Tipo académico" value={newMetaTipoAcademico}
                                        onChange={e => setNewMetaTipoAcademico(e.target.value as 'LICENCIATURA' | 'ESPECIALIDAD')}
                                        className="ui-campo min-w-0 max-w-full"
                                    >
                                        <option value="LICENCIATURA">Licenciatura</option>
                                        <option value="ESPECIALIDAD">Especialidad</option>
                                    </select>
                                </div>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <label className="text-xs ui-texto-secundario font-semibold">Tipo de periodo:</label>
                                    <select
                                        aria-label="Tipo de periodo" value={newMetaTipoPeriodo}
                                        onChange={e => setNewMetaTipoPeriodo(e.target.value as 'CUATRIMESTRAL' | 'SEMESTRAL')}
                                        className="ui-campo min-w-0 max-w-full"
                                    >
                                        <option value="CUATRIMESTRAL">Cuatrimestral</option>
                                        <option value="SEMESTRAL">Semestral</option>
                                    </select>
                                </div>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <label className="text-xs ui-texto-secundario font-semibold">RVOE / No. Acuerdo:</label>
                                    <input
                                        type="text"
                                        aria-label="RVOE o número de acuerdo" value={newMetaRvoe}
                                        onChange={e => setNewMetaRvoe(e.target.value)}
                                        placeholder="Ej. 20090890"
                                        className="ui-campo min-w-0 max-w-full"
                                    />
                                </div>
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <label className="text-xs ui-texto-secundario font-semibold">Fecha acuerdo:</label>
                                    <input
                                        type="date"
                                        aria-label="Fecha de acuerdo" value={newMetaRvoeFecha}
                                        onChange={e => setNewMetaRvoeFecha(e.target.value)}
                                        className="ui-campo min-w-0 max-w-full"
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {importingInfo && (
                        <div className="px-6 py-2 bg-blue-50 text-blue-700 text-xs font-semibold border-b border-blue-100 flex items-center justify-between">
                            <span>✅ Importación exitosa.</span>
                            <span>{importingInfo.total} insertados · {importingInfo.skipped} ignorados por duplicidad.</span>
                        </div>
                    )}

                    {/* Items list */}
                    <div className="divide-y divide-gray-100 dark:divide-gray-800">
                        {filteredItems.length === 0 && (
                            <div className="px-6 py-12 text-center ui-texto-secundario text-sm">
                                No hay ítems. Agrega el primero arriba.
                            </div>
                        )}
                        {filasVisibles.map((item, idx) => (
                            <motion.div
                                initial={{ opacity: 0, x: -10 }} 
                                animate={{ opacity: 1, x: 0 }} 
                                transition={{ delay: idx * 0.05, duration: 0.2 }}
                                key={item.id}
                                className={`flex items-center gap-3 px-6 py-3 group transition-colors
                  ${item.activo ? 'hover:bg-[#f2f3f5] dark:hover:bg-gray-800/50' : 'bg-[#f2f3f5] dark:bg-gray-800/30 opacity-60'}`}
                            >
                                {/* Order badge */}
                                <span className="ui-texto-tenue w-6 shrink-0 text-center text-xs font-bold tabular-nums">{inicioVisible + idx + 1}</span>

                                {/* Value */}
                                {editingId === item.id ? (
                                    <div className="flex-grow flex flex-col gap-2">
                                        <input
                                            autoFocus
                                            type="text"
                                            value={editValue}
                                            onChange={e => setEditValue(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Enter') handleSaveEdit(item); if (e.key === 'Escape') setEditingId(null); }}
                                            aria-label="Valor del catálogo" className="ui-campo w-full uppercase"
                                        />
                                        {item.tipo === 'licenciatura' && (
                                            <div className="flex flex-col gap-2">
                                                <div className="flex flex-wrap gap-2 items-center">
                                                    <select
                                                        aria-label="Tipo académico" value={editMetaTipoAcademico}
                                                        onChange={e => setEditMetaTipoAcademico(e.target.value as 'LICENCIATURA' | 'ESPECIALIDAD')}
                                                        className="ui-campo min-w-0 max-w-full"
                                                    >
                                                        <option value="LICENCIATURA">Licenciatura</option>
                                                        <option value="ESPECIALIDAD">Especialidad</option>
                                                    </select>
                                                    <select
                                                        aria-label="Tipo de periodo" value={editMetaTipoPeriodo}
                                                        onChange={e => setEditMetaTipoPeriodo(e.target.value as 'CUATRIMESTRAL' | 'SEMESTRAL')}
                                                        className="ui-campo min-w-0 max-w-full"
                                                    >
                                                        <option value="CUATRIMESTRAL">Cuatrimestral</option>
                                                        <option value="SEMESTRAL">Semestral</option>
                                                    </select>
                                                </div>
                                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                    <label className="text-xs ui-texto-secundario font-semibold">RVOE / No. Acuerdo:</label>
                                                    <input
                                                        type="text"
                                                        aria-label="RVOE o número de acuerdo" value={editMetaRvoe}
                                                        onChange={e => setEditMetaRvoe(e.target.value)}
                                                        placeholder="Ej. 20090890"
                                                        className="ui-campo min-w-0 max-w-full"
                                                    />
                                                </div>
                                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                    <label className="text-xs ui-texto-secundario font-semibold">Fecha acuerdo:</label>
                                                    <input
                                                        type="date"
                                                        aria-label="Fecha de acuerdo" value={editMetaRvoeFecha}
                                                        onChange={e => setEditMetaRvoeFecha(e.target.value)}
                                                        className="ui-campo min-w-0 max-w-full"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="flex-grow flex flex-col gap-0.5">
                                        <span className={`text-sm font-semibold ${item.activo ? 'text-[#222222] dark:text-gray-100' : 'ui-texto-secundario line-through'}`}>
                                            {item.valor}
                                        </span>
                                        {item.tipo === 'licenciatura' && item.metadata && (
                                            <div className="flex flex-wrap gap-1.5">
                                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-[#1456f0] border border-indigo-100 font-semibold">
                                                    {item.metadata.tipo_academico === 'ESPECIALIDAD' ? 'Especialidad' : 'Licenciatura'}
                                                </span>
                                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-50 text-cyan-600 border border-cyan-100 font-semibold">
                                                    {item.metadata.tipo_periodo === 'SEMESTRAL' ? 'Semestral' : 'Cuatrimestral'}
                                                </span>
                                                {item.metadata.rvoe && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-600 border border-violet-100 font-semibold">
                                                        RVOE: {item.metadata.rvoe}
                                                    </span>
                                                )}
                                                {item.metadata.rvoe_fecha && (
                                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-100 font-semibold">
                                                        {formatFechaRvoe(item.metadata.rvoe_fecha)}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Status badge */}
                                <span className={`hidden sm:inline-block text-xs px-2 py-0.5 rounded-full font-bold border
                  ${item.activo
                                        ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                                        : 'bg-gray-100 dark:bg-[#1c2228] ui-texto-secundario border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)]'}`}>
                                    {item.activo ? 'Activo' : 'Inactivo'}
                                </span>

                                {/* Actions */}
                                <div className="flex items-center gap-1 flex-wrap">
                                    {editingId === item.id ? (
                                        <>
                                            <button
                                                onClick={() => handleSaveEdit(item)}
                                                className="ui-boton ui-boton-discreto"
                                                aria-label="Guardar"
                                            >
                                                <Save size={15} />
                                            </button>
                                            <button
                                                onClick={() => setEditingId(null)}
                                                className="ui-boton ui-boton-discreto"
                                                aria-label="Cancelar"
                                            >
                                                <X size={15} />
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <button
                                                onClick={() => handleEdit(item)}
                                                className="ui-boton ui-boton-discreto"
                                                aria-label="Editar"
                                            >
                                                <Edit2 size={15} />
                                            </button>
                                            <button
                                                onClick={() => handleToggleActivo(item)}
                                                className={`p-1.5 rounded-[8px] transition-colors
                          ${item.activo
                                                        ? 'text-amber-500 hover:bg-amber-50'
                                                        : 'text-emerald-500 hover:bg-emerald-50'}`}
                                                title={item.activo ? 'Desactivar' : 'Activar'}
                                            >
                                                {item.activo ? <XCircle size={15} /> : <CheckCircle size={15} />}
                                            </button>
                                            <button
                                                onClick={() => handleDelete(item)}
                                                className="p-1.5 rounded-[8px] text-red-400 hover:bg-red-50 transition-colors"
                                                title="Eliminar"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            </motion.div>
                        ))}
                    </div>
                    {paginarConceptos && filteredItems.length > 0 && (
                        <nav className="ui-paginacion" aria-label="Páginas de conceptos">
                            <span>{inicioVisible + 1}–{inicioVisible + filasVisibles.length} de {filteredItems.length} conceptos</span>
                            <div className="ui-paginacion-grupo">
                                <button type="button" className="ui-boton ui-boton-secundario"
                                    disabled={saving || Boolean(editingId) || paginaVisible === 1}
                                    onClick={() => setPaginaConceptos(paginaVisible - 1)}>Anterior</button>
                                <span role="status">Página {paginaVisible} de {paginasConceptos}</span>
                                <button type="button" className="ui-boton ui-boton-secundario"
                                    disabled={saving || Boolean(editingId) || paginaVisible === paginasConceptos}
                                    onClick={() => setPaginaConceptos(paginaVisible + 1)}>Siguiente</button>
                            </div>
                        </nav>
                    )}
                </div>

                {/* Footer tip */}
                <p className="text-xs ui-texto-secundario text-center mt-4">
                    💡 Los ítems <strong>inactivos</strong> no aparecerán en los formularios, pero se conservan en la BD.
                    Puedes reactivarlos cuando los necesites.
                </p>
            </div>
            <ModalConfirmacion {...confirmModal} />
        </div>
    );
}
