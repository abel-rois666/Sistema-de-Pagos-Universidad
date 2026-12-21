import EstadoError from './ui/EstadoError';
import { eliminarGruposAtomico } from '../services/operacionesAcademicasService';
import SeleccionVisible from './ui/SeleccionVisible';
import { cambiarSeleccionVisible } from '../utils/seleccionVisible';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { Grupo } from '../types';
import ModalDetallesGrupo from './modals/ModalDetallesGrupo';
import ModalCrearGrupo from './modals/ModalCrearGrupo';
import ModalConfirmacion, { ModalConfirmacionProps } from './ui/ModalConfirmacion';
import { Plus, Trash2, ChevronUp, ChevronDown, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../store/useAppStore';
import { useCicloModulo } from '../hooks/useCicloModulo';
import { formatCicloEscolar } from '../utils/formatUtils';
import ResumenInscripcionesCiclo from './inscripciones/ResumenInscripcionesCiclo';
import PanelReportesGrupo from './reportesAcademicos/PanelReportesGrupo';
import MenuDirectorio from './personal/MenuDirectorio';
import './gruposConfig.css';

const COLUMNAS_GRUPOS = [
  { key: 'codigo', label: 'Código' }, { key: 'licenciatura', label: 'Licenciatura / Plan' },
  { key: 'ciclo', label: 'Ciclo' }, { key: 'grado_turno', label: 'Grado / Turno' },
  { key: 'alumnos', label: 'Alumnos' }, { key: 'estatus', label: 'Estatus' },
];

export default function GruposConfig() {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorConsulta, setErrorConsulta] = useState('');
  const [selectedGrupo, setSelectedGrupo] = useState<Grupo | null>(null);
  const [grupoReportesSeleccionado, setGrupoReportesSeleccionado] = useState<Grupo | null>(null);
  const [isModalDetallesOpen, setIsModalDetallesOpen] = useState(false);
  const [isModalCrearOpen, setIsModalCrearOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [licenciaturaFilter, setLicenciaturaFilter] = useState('');
  const [turnoFilter, setTurnoFilter] = useState('');
  const [pagina, setPagina] = useState(1);
  const [filasPorPagina, setFilasPorPagina] = useState(10);
  const [confirmModal, setConfirmModal] = useState<ModalConfirmacionProps>({ isOpen: false, title: '', message: '', onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })) });
  const { activeCicloId, ciclos, currentUser } = useAppStore();
  const puedeVerReportesGrupo = ['ADMINISTRADOR', 'COORDINADOR ACADEMICO', 'COORDINADOR CONTROL ESCOLAR'].includes(
    currentUser?.rol || ''
  );
  const [cicloFiltroId, setCicloFiltroId] = useCicloModulo('grupos', ciclos, activeCicloId, currentUser?.id);
  const consultaGrupos = useRef(0);

  useEffect(() => {
    setPagina(1);
    setSelectedIds([]);
    setGrupoReportesSeleccionado(null);
    void fetchGrupos();
  }, [cicloFiltroId]);

  const fetchGrupos = async () => {
    setErrorConsulta('');
    const numeroConsulta = ++consultaGrupos.current;
    try {
      setLoading(true);
      if (!cicloFiltroId) {
        setGrupos([]);
        return;
      }

      const { data, error } = await supabase
        .from('grupos')
        .select('*, ciclo:ciclos_escolares!inner(*), plan:planes_estudio(*, carrera:carreras(nombre))')
        .eq('ciclo_id', cicloFiltroId)
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      const filas = (data || []) as unknown as Grupo[];
      const alumnosPorGrupo = new Map<string, Set<string>>();
      for (let bloque = 0; bloque < filas.length; bloque += 50) {
        const ids = filas.slice(bloque, bloque + 50).map(grupo => grupo.id);
        for (let inicio = 0; ; inicio += 1000) {
          const { data: relaciones, error: errorRelaciones } = await supabase.from('alumnos_grupos')
            .select('id,grupo_id,alumno_id').in('grupo_id', ids).order('id').range(inicio, inicio + 999);
          if (errorRelaciones) throw errorRelaciones;
          for (const relacion of relaciones || []) {
            if (!alumnosPorGrupo.has(relacion.grupo_id)) alumnosPorGrupo.set(relacion.grupo_id, new Set());
            alumnosPorGrupo.get(relacion.grupo_id)!.add(relacion.alumno_id);
          }
          if (!relaciones || relaciones.length < 1000) break;
        }
      }
      if (numeroConsulta === consultaGrupos.current) setGrupos(filas.map(grupo => ({ ...grupo, total_alumnos: alumnosPorGrupo.get(grupo.id)?.size || 0 })));
    } catch (error: any) {
      if (numeroConsulta === consultaGrupos.current) { setErrorConsulta('No se pudieron consultar los grupos de este ciclo.'); setGrupos([]); toast.error('Error al cargar los grupos: ' + error.message); }
      console.error(error);
    } finally {
      if (numeroConsulta === consultaGrupos.current) setLoading(false);
    }
  };
  const handleDeleteGrupo = async (id: string, codigo: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Eliminar Grupo',
      message: `¿Estás seguro de que deseas eliminar el grupo ${codigo}? Esta acción eliminará las materias y alumnos vinculados al grupo y no se puede deshacer.`,
      type: 'danger',
      onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          await eliminarGruposAtomico([id]);
          setSelectedIds(prev => prev.filter(seleccionado => seleccionado !== id));
          toast.success('Grupo eliminado exitosamente');
          fetchGrupos();
        } catch (error: any) {
          toast.error('Error al eliminar grupo: ' + error.message);
          console.error(error);
        }
      }
    });
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedIds(prev => cambiarSeleccionVisible(prev, idsVisibles, e.target.checked));
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleBulkEstatus = async (nuevoEstatus: 'activo' | 'inactivo') => {
    try {
      setLoading(true);
      const { error } = await supabase
        .from('grupos')
        .update({ estatus: nuevoEstatus })
        .in('id', selectedIds);
      if (error) throw error;
      toast.success(`Estatus actualizado para ${selectedIds.length} grupos`);
      setSelectedIds([]);
      fetchGrupos();
    } catch (error: any) {
      toast.error('Error al actualizar estatus: ' + error.message);
      setLoading(false);
    }
  };

  const handleBulkDelete = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Eliminar Grupos Múltiples',
      message: `¿Estás seguro de que deseas eliminar ${selectedIds.length} grupos? Esta acción eliminará las materias y alumnos vinculados y no se puede deshacer.`,
      type: 'danger',
      onCancel: () => setConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        try {
          setLoading(true);
          await eliminarGruposAtomico(selectedIds);
          toast.success(`${selectedIds.length} grupos eliminados correctamente`);
          setSelectedIds([]);
          fetchGrupos();
        } catch (error: any) {
          toast.error('Error al eliminar grupos: ' + error.message);
          setLoading(false);
        }
      }
    });
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
    setPagina(1);
  };

  const filteredGrupos = useMemo(() => {
    let result = [...grupos];
    
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(g => 
        g.codigo_grupo?.toLowerCase().includes(term) ||
        g.plan?.nombre?.toLowerCase().includes(term) ||
        g.plan?.carrera?.nombre?.toLowerCase().includes(term)
      );
    }

    if (licenciaturaFilter) {
      result = result.filter(g => {
        const lic = g.plan?.carrera?.nombre || g.plan?.nombre || '';
        return lic === licenciaturaFilter;
      });
    }

    if (turnoFilter) {
      result = result.filter(g => g.turno === turnoFilter);
    }

    return result;
  }, [grupos, searchTerm, licenciaturaFilter, turnoFilter]);

  const sortedGrupos = useMemo(() => {
    let sortable = [...filteredGrupos];
    if (sortConfig !== null) {
      sortable.sort((a: any, b: any) => {
        let valA: any = '';
        let valB: any = '';

        if (sortConfig.key === 'codigo') {
          valA = a.codigo_grupo;
          valB = b.codigo_grupo;
        } else if (sortConfig.key === 'licenciatura') {
          valA = a.plan?.carrera?.nombre || a.plan?.nombre || '';
          valB = b.plan?.carrera?.nombre || b.plan?.nombre || '';
        } else if (sortConfig.key === 'ciclo') {
          valA = a.ciclo?.nombre || a.ciclo?.descripcion || '';
          valB = b.ciclo?.nombre || b.ciclo?.descripcion || '';
        } else if (sortConfig.key === 'grado_turno') {
          valA = `${a.es_multigrado ? `Bloque ${a.grado} Grados ${a.grado_inicio}-${a.grado_fin}` : a.grado} ${a.turno}`;
          valB = `${b.es_multigrado ? `Bloque ${b.grado} Grados ${b.grado_inicio}-${b.grado_fin}` : b.grado} ${b.turno}`;
        } else if (sortConfig.key === 'alumnos') {
          valA = a.total_alumnos || 0;
          valB = b.total_alumnos || 0;
        } else if (sortConfig.key === 'estatus') {
          valA = a.estatus || '';
          valB = b.estatus || '';
        }

        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortable;
  }, [filteredGrupos, sortConfig]);

  const paginas = Math.max(1, Math.ceil(sortedGrupos.length / filasPorPagina));
  const paginaActual = Math.min(pagina, paginas);
  const desde = (paginaActual - 1) * filasPorPagina;
  const gruposVisibles = sortedGrupos.slice(desde, desde + filasPorPagina);
  const idsVisibles = gruposVisibles.map(fila => fila.id);
  useEffect(() => {
    if (!loading && !errorConsulta && pagina !== paginaActual) setPagina(paginaActual);
  }, [loading, errorConsulta, pagina, paginaActual]);

  const SortIcon = ({ columnKey }: { columnKey: string }) => {
    if (sortConfig?.key !== columnKey) {
      return <ChevronDown size={14} className="text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity" />;
    }
    return sortConfig.direction === 'asc' ? <ChevronUp size={14} className="text-[#1456f0]" /> : <ChevronDown size={14} className="text-[#1456f0]" />;
  };


  return (
    <div className="flex-1 overflow-auto bg-gray-50/50 dark:bg-[#181e25] flex flex-col p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl w-full mx-auto space-y-6">
        <ResumenInscripcionesCiclo cicloId={cicloFiltroId}/>
        
        {/* Header & Controls */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#222222] dark:text-gray-100 tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
                Gestión de Grupos
              </h1>
              <p className="text-sm text-[#45515e] dark:text-gray-400 mt-1">
                Administra los grupos y clases asignadas en los ciclos escolares.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setIsModalCrearOpen(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-[#1456f0] hover:bg-blue-700 rounded-lg transition-colors shadow-sm whitespace-nowrap"
              >
                <Plus size={18} /> Nuevo Grupo
              </button>
            </div>
          </div>
          
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
            <div className="w-full lg:w-52 lg:shrink-0">
              <label htmlFor="grupos-ciclo-filtro" className="mb-1 block text-xs font-semibold text-[#45515e] dark:text-gray-300">Ciclo de grupos</label>
              <select id="grupos-ciclo-filtro" value={cicloFiltroId} onChange={event => setCicloFiltroId(event.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-[#222222] dark:border-gray-700 dark:bg-[#1c2228] dark:text-gray-200">
                <option value="">Selecciona un ciclo...</option>
                {[...ciclos].sort((a,b) => b.nombre.localeCompare(a.nombre, 'es', { numeric: true }) || formatCicloEscolar(a).localeCompare(formatCicloEscolar(b), 'es')).map(ciclo => <option key={ciclo.id} value={ciclo.id}>{formatCicloEscolar(ciclo)}</option>)}
              </select>
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor="grupos-buscar" className="mb-1 block text-xs font-semibold text-[#45515e] dark:text-gray-300">Buscar grupo</label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Search size={18} className="text-gray-400" />
                </div>
                <input aria-keyshortcuts="Control+K Meta+K"
                  id="grupos-buscar"
                  type="text"
                  placeholder="Buscar por código, plan o licenciatura..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setPagina(1); }}
                  className="ui-placeholder w-full rounded-lg border border-gray-200 bg-white py-2 pl-10 pr-4 text-sm text-[#222222] transition-shadow focus:outline-none focus:ring-2 focus:ring-[#1456f0] dark:border-gray-700 dark:bg-[#1c2228] dark:text-gray-200"
                />
              </div>
            </div>
            
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              <select
                aria-label="Licenciatura"
                value={licenciaturaFilter}
                onChange={(e) => { setLicenciaturaFilter(e.target.value); setPagina(1); }}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-[#222222] focus:outline-none focus:ring-2 focus:ring-[#1456f0] dark:border-gray-700 dark:bg-[#1c2228] dark:text-gray-200 sm:w-48"
              >
                <option value="">Todas las licenciaturas</option>
                {Array.from(new Set(grupos.map((g: any) => g.plan?.carrera?.nombre || g.plan?.nombre || '').filter(Boolean))).sort((a: string, b: string) => a.localeCompare(b, 'es')).map((lic: any) => (
                  <option key={lic} value={lic}>{lic}</option>
                ))}
              </select>

              <select
                aria-label="Turno"
                value={turnoFilter}
                onChange={(e) => { setTurnoFilter(e.target.value); setPagina(1); }}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-[#222222] focus:outline-none focus:ring-2 focus:ring-[#1456f0] dark:border-gray-700 dark:bg-[#1c2228] dark:text-gray-200 sm:w-40"
              >
                <option value="">Todos los turnos</option>
                {Array.from(new Set(grupos.map((g: any) => g.turno).filter(t => !!t && t !== 'undefined' && t !== 'null'))).sort((a: string, b: string) => { const orden = ['MATUTINO', 'VESPERTINO', 'MIXTO']; const peso = (valor: string) => orden.indexOf(valor.toUpperCase()) < 0 ? 99 : orden.indexOf(valor.toUpperCase()); return peso(a) - peso(b) || a.localeCompare(b, 'es'); }).map((t: any) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {grupoReportesSeleccionado && (
          <PanelReportesGrupo
            key={grupoReportesSeleccionado.id}
            grupo={grupoReportesSeleccionado}
            onCerrar={() => setGrupoReportesSeleccionado(null)}
          />
        )}

        {/* Tabla */}
        <section className="grupos-listado" aria-label="Grupos del ciclo" aria-busy={loading}>
          {selectedIds.length > 0 && !loading && !errorConsulta && (
            <div className="grupos-seleccion">
              <span role="status"><strong>{selectedIds.length}</strong> {selectedIds.length === 1 ? 'grupo seleccionado' : 'grupos seleccionados'} · {selectedIds.filter(id => !idsVisibles.includes(id)).length} fuera de esta página</span>
              <button type="button" onClick={() => setSelectedIds([])} className="grupos-accion">Limpiar selección</button>
              <select aria-label="Cambiar estatus de los grupos seleccionados" className="ui-campo" value="" onChange={(e) => {
                const estatus = e.currentTarget.value;
                if (estatus === 'activo' || estatus === 'inactivo') void handleBulkEstatus(estatus);
              }}>
                <option value="" disabled>Cambiar estatus</option><option value="activo">Activar</option><option value="inactivo">Inactivar</option>
              </select>
              <button type="button" className="grupos-accion grupos-accion-peligro" onClick={handleBulkDelete}><Trash2 size={15} aria-hidden="true" /> Eliminar selección</button>
            </div>
          )}
          {!loading && !errorConsulta && gruposVisibles.length > 0 && (
            <div className="grupos-controles-compactos">
              <label><SeleccionVisible seleccion={selectedIds} visibles={idsVisibles} onChange={handleSelectAll} etiqueta="Seleccionar grupos de esta página" /> Seleccionar página</label>
              <div className="ui-paginacion-grupo">
                <label>Ordenar por <select className="ui-campo" value={sortConfig?.key ?? ''} onChange={(e) => {
                  const key = e.currentTarget.value;
                  setSortConfig(key ? { key, direction: 'asc' } : null); setPagina(1);
                }}><option value="">Más recientes</option>{COLUMNAS_GRUPOS.map(({key, label}) => <option key={key} value={key}>{label}</option>)}</select></label>
                {sortConfig && <button type="button" className="ui-boton ui-boton-secundario" onClick={() => handleSort(sortConfig.key)}>
                  {sortConfig.direction === 'asc' ? 'Ascendente ↑' : 'Descendente ↓'}
                </button>}
              </div>
            </div>
          )}
            <table className="grupos-tabla" role="table" aria-label="Grupos del ciclo">
              <colgroup><col className="grupos-col-seleccion"/><col className="grupos-col-codigo"/><col className="grupos-col-plan"/><col className="grupos-col-ciclo"/><col className="grupos-col-grado"/><col className="grupos-col-alumnos"/><col className="grupos-col-estatus"/><col className="grupos-col-acciones"/></colgroup>
              <thead className="ui-tabla-encabezado" role="rowgroup">
                <tr role="row">
                  <th scope="col" className="grupos-celda-seleccion">
                    <SeleccionVisible
                      seleccion={selectedIds}
                      visibles={loading || errorConsulta ? [] : idsVisibles}
                      onChange={handleSelectAll}
                      etiqueta="Seleccionar grupos de esta página"
                      className="w-4 h-4 text-[#1456f0] border-gray-300 rounded focus:ring-[#1456f0] focus:ring-2 bg-gray-50 dark:bg-[#181e25] dark:border-gray-600 cursor-pointer"
                    />
                  </th>
                  {COLUMNAS_GRUPOS.map(({ key, label }) => <th key={key} scope="col"
                    aria-sort={sortConfig?.key === key ? sortConfig.direction === 'asc' ? 'ascending' : 'descending' : undefined}>
                    <button type="button" className="ui-tabla-orden group" onClick={() => handleSort(key)}>
                      {label}<SortIcon columnKey={key} />
                    </button>
                  </th>)}
                  <th scope="col" className="grupos-celda-acciones">Acciones</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                      Cargando grupos...
                    </td>
                  </tr>
                ) : errorConsulta ? <tr><td colSpan={8} className="grupos-celda-mensaje"><EstadoError mensaje={errorConsulta} onReintentar={() => void fetchGrupos()} /></td></tr> : gruposVisibles.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                      {grupos.length ? 'No hay grupos que coincidan con los filtros.' : 'No hay grupos registrados en este ciclo.'}
                    </td>
                  </tr>
                ) : (
                  gruposVisibles.map(grupo => (
                    <tr key={grupo.id} role="row" className="grupos-fila" data-seleccionado={selectedIds.includes(grupo.id) || undefined}>
                      <td role="cell" className="grupos-celda-seleccion">
                        <input 
                          type="checkbox"
                          aria-label={`Seleccionar grupo ${grupo.codigo_grupo}`}
                          checked={selectedIds.includes(grupo.id)}
                          onChange={() => handleSelectOne(grupo.id)}
                          className="w-4 h-4 text-[#1456f0] border-gray-300 rounded focus:ring-[#1456f0] focus:ring-2 bg-gray-50 dark:bg-[#181e25] dark:border-gray-600 cursor-pointer"
                        />
                      </td>
                      <th scope="row" role="rowheader" className="grupos-celda-codigo">
                        <div className="font-semibold text-[#222222] dark:text-gray-100">{grupo.codigo_grupo}</div>
                      </th>
                      <td role="cell" className="grupos-celda-plan">
                        <div className="font-medium">
                          {grupo.plan?.carrera?.nombre || grupo.plan?.nombre || 'Sin Plan'}
                        </div>
                        <div className="grupos-dato-secundario">{grupo.plan?.nombre || ''}</div>
                      </td>
                      <td role="cell">
                        <span className="grupos-etiqueta-compacta">Ciclo</span>
                        {grupo.ciclo ? formatCicloEscolar(grupo.ciclo) : 'N/A'}
                      </td>
                      <td role="cell">
                        <span className="grupos-etiqueta-compacta">Grado / Turno</span>
                        <div className="text-[#45515e] dark:text-gray-300">{grupo.es_multigrado ? `Bloque ${grupo.grado} · Grados ${grupo.grado_inicio}–${grupo.grado_fin}` : grupo.grado || '-'}</div>
                        <div className="grupos-dato-secundario">{grupo.turno || '-'}</div>
                      </td>
                      <td role="cell">
                        <span className="grupos-etiqueta-compacta">Alumnos</span>
                        <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-bold text-sm">
                          {grupo.total_alumnos || 0}
                        </div>
                      </td>
                      <td role="cell">
                        <span className="grupos-etiqueta-compacta">Estatus</span>
                        {grupo.estatus?.toLowerCase() === 'activo' ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800/50">
                            Activo
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800/50">
                            {grupo.estatus || 'Inactivo'}
                          </span>
                        )}
                      </td>
                      <td role="cell" className="grupos-celda-acciones">
                        <div className="grupos-acciones">
                          <button type="button"
                            onClick={() => {
                              setSelectedGrupo(grupo);
                              setIsModalDetallesOpen(true);
                            }}
                            className="ui-boton ui-boton-secundario grupos-ver-detalles"
                          >
                            Ver detalles
                          </button>
                          <MenuDirectorio nombre={grupo.codigo_grupo} acciones={[
                            ...(puedeVerReportesGrupo ? [{ texto: 'Reportes del grupo', ejecutar: () => setGrupoReportesSeleccionado(grupo) }] : []),
                            { texto: 'Eliminar', peligro: true, ejecutar: () => handleDeleteGrupo(grupo.id, grupo.codigo_grupo) },
                          ]} />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          {!loading && !errorConsulta && sortedGrupos.length > 0 && (
            <nav className="ui-paginacion" aria-label="Páginas de grupos">
              <label className="ui-paginacion-grupo">Filas por página <select className="ui-campo" value={filasPorPagina} onChange={(e) => {
                setFilasPorPagina(Number(e.currentTarget.value)); setPagina(1);
              }}>{[10, 20, 50, 100].map(cantidad => <option key={cantidad}>{cantidad}</option>)}</select></label>
              <span aria-live="polite">{desde + 1}–{desde + gruposVisibles.length} de {sortedGrupos.length} grupos</span>
              <div className="ui-paginacion-grupo">
                <button type="button" className="ui-boton ui-boton-secundario" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>Anterior</button>
                <span>Página {paginaActual} de {paginas}</span>
                <button type="button" className="ui-boton ui-boton-secundario" disabled={paginaActual === paginas} onClick={() => setPagina(paginaActual + 1)}>Siguiente</button>
              </div>
            </nav>
          )}
        </section>
      </div>

      <ModalDetallesGrupo
        isOpen={isModalDetallesOpen}
        onClose={() => {
          setIsModalDetallesOpen(false);
          setSelectedGrupo(null);
        }}
        grupo={selectedGrupo}
      />

      <ModalCrearGrupo
        isOpen={isModalCrearOpen}
        onClose={() => setIsModalCrearOpen(false)}
        onGrupoCreated={(_grupoId, nuevoCicloId) => {
          setSearchTerm('');
          setLicenciaturaFilter('');
          setTurnoFilter('');
          setPagina(1);
          if (nuevoCicloId === cicloFiltroId) void fetchGrupos();
          else setCicloFiltroId(nuevoCicloId);
        }}
      />
      
      <ModalConfirmacion {...confirmModal} />
    </div>
  );
}
