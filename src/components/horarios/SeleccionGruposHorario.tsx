import { useState } from 'react';
import { MapPin } from 'lucide-react';
import Buscador from '../ui/Buscador';
import type { CargaHorario, GrupoHorario } from '../../horarios/types';

type Ubicacion = { aula: string; sede: string };

interface Props {
  key?: string;
  grupos: GrupoHorario[];
  cargas: CargaHorario[];
  seleccionados: string[];
  incluidas: ReadonlySet<string>;
  ubicaciones: Record<string, Ubicacion>;
  bloqueado: boolean;
  guardando: boolean;
  onSeleccionar: (ids: string[]) => void;
  onUbicacion: (id: string, ubicacion: Ubicacion) => void;
  onGuardar: (grupo: GrupoHorario) => void;
}

const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function SeleccionGruposHorario({
  grupos, cargas, seleccionados, incluidas, ubicaciones, bloqueado, guardando,
  onSeleccionar, onUbicacion, onGuardar,
}: Props) {
  const [buscar, setBuscar] = useState('');
  const [grupoAbierto, setGrupoAbierto] = useState<string | null>(null);
  const termino = normalizar(buscar.trim());
  const visibles = grupos.filter(g => normalizar(`${g.codigo} ${g.turno} ${g.carreraNombre || ''}`).includes(termino));
  const cantidades = new Map<string, { total: number; incluidas: number }>();
  for (const carga of cargas) {
    const cuenta = cantidades.get(carga.grupoId) || { total: 0, incluidas: 0 };
    cuenta.total++;
    if (incluidas.has(carga.id)) cuenta.incluidas++;
    cantidades.set(carga.grupoId, cuenta);
  }

  return <div className="mt-4">
    <Buscador className="max-w-sm" etiqueta="Buscar grupo" placeholder="Código, licenciatura o turno" valor={buscar} onChange={setBuscar}/>
    <ul className="mt-3 divide-y rounded-xl border border-[var(--ui-borde)]">
      {visibles.map(grupo => {
        const incluido = seleccionados.includes(grupo.id);
        const abierta = grupoAbierto === grupo.id;
        const ubicacion = ubicaciones[grupo.id] || { sede: grupo.sede || '', aula: grupo.aula || '' };
        const pendiente = ubicacion.sede.trim() !== (grupo.sede || '').trim() || ubicacion.aula.trim() !== (grupo.aula || '').trim();
        const cuenta = cantidades.get(grupo.id);
        const detalleId = `horario-ubicacion-${grupo.id}`;
        return <li key={grupo.id} className="border-[var(--ui-borde)]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" checked={incluido} disabled={bloqueado}
                onChange={() => onSeleccionar(incluido ? seleccionados.filter(id => id !== grupo.id) : [...seleccionados, grupo.id])}/>
              <span>
                <strong className="block">{grupo.codigo}</strong>
                <small className="ui-texto-secundario">{grupo.turno} · {cuenta?.incluidas ?? 0} de {cuenta?.total ?? 0} materias</small>
              </span>
            </label>
            <span className="hidden text-xs ui-texto-secundario sm:inline" aria-hidden="true">{incluido ? 'Incluido' : 'Omitido'}</span>
            <button type="button" className="ui-boton ui-boton-secundario" aria-expanded={abierta && incluido} aria-controls={abierta && incluido ? detalleId : undefined}
              disabled={!incluido || bloqueado} aria-label={`Sede y aula de ${grupo.codigo}`}
              onClick={() => setGrupoAbierto(abierta ? null : grupo.id)}>
              <MapPin size={16} aria-hidden="true"/> Sede y aula
            </button>
          </div>
          {pendiente && <p className="px-3 pb-2 text-xs font-semibold text-[var(--ui-aviso-texto)]">Ubicación sin guardar</p>}
          {abierta && incluido && <div id={detalleId} className="flex flex-wrap items-end gap-3 bg-[var(--ui-suave)] p-3">
            <label className="flex w-full flex-col gap-1 text-sm sm:w-auto">Sede
              <input className="ui-campo" value={ubicacion.sede} disabled={bloqueado}
                onChange={e => onUbicacion(grupo.id, { ...ubicacion, sede: e.target.value })}/>
            </label>
            <label className="flex w-full flex-col gap-1 text-sm sm:w-auto">Aula
              <input className="ui-campo" value={ubicacion.aula} disabled={bloqueado}
                onChange={e => onUbicacion(grupo.id, { ...ubicacion, aula: e.target.value })}/>
            </label>
            <button type="button" className="ui-boton ui-boton-secundario" disabled={bloqueado || guardando || !pendiente}
              onClick={() => onGuardar(grupo)}>Guardar ubicación</button>
          </div>}
        </li>;
      })}
    </ul>
    {!visibles.length && <p role="status" className="mt-3 text-sm ui-texto-secundario">
      {grupos.length ? 'No hay grupos que coincidan con la búsqueda.' : 'Este ciclo no tiene grupos activos.'}
    </p>}
  </div>;
}
