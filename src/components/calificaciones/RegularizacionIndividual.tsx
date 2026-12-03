import { useEffect, useId, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { useProteccionCaptura } from '../../app/ProteccionCaptura';
import { normalizarValorCaptura } from '../../calificaciones/captura';
import { evaluarIntentos } from '../../calificaciones/elegibilidadIntentos';
import {
  consultarGruposRecursamiento, consultarRegularizacion, guardarIntento,
  type GrupoRecursamiento, type MateriaRegularizacion,
} from '../../services/regularizacionAcademicaService';
import EstadoError from '../ui/EstadoError';
import SelectorCicloModulo from '../ui/SelectorCicloModulo';
import type { CicloEscolar } from '../../types';
import { formatCicloEscolar } from '../../utils/formatUtils';

type Accion = 'extraordinario' | 'recursamiento';
const notaVisible = (nota: number | null) => nota == null ? 'Sin calificación' : nota === -555 ? 'NP' : String(nota);

export default function RegularizacionIndividual({ alumnoId, cicloId, ciclos, origenInicialId }: {
  key?: string; alumnoId: string; cicloId: string; ciclos: readonly CicloEscolar[]; origenInicialId?: string;
}) {
  const campo = useId();
  const [materias, setMaterias] = useState<MateriaRegularizacion[]>([]);
  const [materiaId, setMateriaId] = useState(origenInicialId ?? '');
  const [revision, actualizar] = useState(0);
  const [consultando, setConsultando] = useState(true);
  const [errorConsulta, setErrorConsulta] = useState('');
  const [accion, setAccion] = useState<Accion | null>(null);
  const [intentoElegido, setIntentoElegido] = useState<1 | 2 | null>(null);
  const [nota, setNota] = useState('');
  const [np, setNp] = useState(false);
  const [cicloExtraordinarioId, setCicloExtraordinarioId] = useState('');
  const [grupoId, setGrupoId] = useState('');
  const [grupos, setGrupos] = useState<GrupoRecursamiento[]>([]);
  const [cargandoGrupos, setCargandoGrupos] = useState(false);
  const [errorGrupos, setErrorGrupos] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [errorGuardado, setErrorGuardado] = useState('');
  const solicitarSalida = useProteccionCaptura(Boolean(nota || np || grupoId || cicloExtraordinarioId), guardando);
  const materia = materias.find(fila => fila.id === materiaId);
  const estado = materia?.estado;
  const opciones = materia && estado ? evaluarIntentos({
    finalOrdinaria: materia.final_ordinaria, extraordinarios: [estado.primera, estado.segunda],
    minimaAprobatoria: estado.minima, tieneRecursamiento: estado.tiene_recursamiento,
  }) : null;
  const numero = estado && opciones?.siguienteExtraordinario === estado.siguiente_extraordinario
    ? estado.siguiente_extraordinario : null;
  const cambioDeIntento = accion === 'extraordinario' && numero !== intentoElegido;
  const puedeRecursar = Boolean(estado?.permite_recursamiento && opciones?.permiteRecursamiento);
  const cicloOrdinario = ciclos.find(ciclo => ciclo.id === cicloId);
  const cicloPrimerExtra = materia?.extraordinarios?.find(extra => extra.numero === 1) ?? cicloOrdinario;
  const cicloSegundoExtra = materia?.extraordinarios?.find(extra => extra.numero === 2) ?? cicloOrdinario;
  const fechaMinima = [cicloOrdinario?.fecha_inicio || '', numero === 2 ? cicloPrimerExtra?.fecha_inicio || '' : ''].sort()[1];
  const ciclosExtraordinario = ciclos.filter(ciclo => !ciclo.fecha_termino || ciclo.fecha_termino >= fechaMinima);
  const cicloExtraValido = ciclosExtraordinario.some(ciclo => ciclo.id === cicloExtraordinarioId);

  useEffect(() => {
    const consulta = new AbortController();
    setConsultando(true);
    setErrorConsulta('');
    consultarRegularizacion(alumnoId, cicloId, consulta.signal)
      .then(filas => { if (!consulta.signal.aborted) setMaterias(filas); })
      .catch(error => { if (!consulta.signal.aborted) setErrorConsulta(error.message); })
      .finally(() => { if (!consulta.signal.aborted) setConsultando(false); });
    return () => consulta.abort();
  }, [alumnoId, cicloId, revision]);

  useEffect(() => {
    if (!materiaId || accion !== 'recursamiento' || !puedeRecursar) return;
    const consulta = new AbortController();
    setCargandoGrupos(true);
    setErrorGrupos('');
    consultarGruposRecursamiento(materiaId, consulta.signal)
      .then(filas => { if (!consulta.signal.aborted) setGrupos(filas); })
      .catch(error => { if (!consulta.signal.aborted) setErrorGrupos(error.message); })
      .finally(() => { if (!consulta.signal.aborted) setCargandoGrupos(false); });
    return () => consulta.abort();
  }, [materiaId, accion, puedeRecursar, revision]);

  function limpiarFormulario(siguiente: Accion | null = null) {
    setAccion(siguiente);
    setIntentoElegido(siguiente === 'extraordinario' ? numero : null);
    setGrupoId('');
    setCicloExtraordinarioId('');
    setGrupos([]);
    setErrorGrupos('');
    setNota('');
    setNp(false);
    setErrorGuardado('');
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (!materia || guardando || consultando || errorConsulta) return;
    setErrorGuardado('');
    try {
      setGuardando(true);
      if (accion === 'extraordinario' && numero && !cambioDeIntento) {
        if (!cicloExtraValido) throw new Error('Selecciona el ciclo escolar del extraordinario.');
        const valor = normalizarValorCaptura('calificacion_final', np ? -555 : nota);
        if (typeof valor !== 'number') throw new Error('Ingresa la calificación final o marca NP.');
        await guardarIntento(materia, { tipo: 'EXTRAORDINARIO', numero, nota: valor, cicloId: cicloExtraordinarioId });
        toast.success('Extraordinario guardado.');
      } else if (accion === 'recursamiento' && puedeRecursar && grupos.some(grupo => grupo.id === grupoId)) {
        await guardarIntento(materia, { tipo: 'RECURSAMIENTO', grupoId });
        toast.success('Recursamiento inscrito. Captura sus calificaciones en el grupo de destino.');
      } else {
        return;
      }
      limpiarFormulario();
      actualizar(n => n + 1);
    } catch (error) {
      setErrorGuardado(error instanceof Error ? error.message : 'No se pudo guardar el intento.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-labelledby={`${campo}-titulo`} aria-busy={consultando || guardando}
      className="space-y-4 rounded-xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] p-4 text-[var(--ui-texto)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`${campo}-titulo`} className="text-lg font-semibold">Extraordinarios y recursamiento</h3>
        <button type="button" className="ui-boton ui-boton-secundario" disabled={consultando || guardando}
          onClick={() => { setErrorGuardado(''); actualizar(n => n + 1); }}>Actualizar intentos</button>
      </div>
      {errorConsulta && <EstadoError mensaje={errorConsulta} />}
      {consultando && <p role="status" className="text-sm text-[var(--ui-secundario)]">Consultando intentos…</p>}
      {!consultando && !errorConsulta && materias.length === 0 && (
        <p className="text-sm text-[var(--ui-secundario)]">El alumno no tiene inscripciones ordinarias en el ciclo elegido. Selecciona el ciclo en que cursó la materia.</p>
      )}
      {materias.length > 0 && (
        <label className="grid max-w-2xl gap-1 text-sm font-semibold">
          Materia y plan de estudios
          <select className="ui-campo w-full" value={materiaId} disabled={guardando || consultando || Boolean(errorConsulta)}
            onChange={evento => {
              const id = evento.target.value;
              solicitarSalida(() => { limpiarFormulario(); setMateriaId(id); });
            }}>
            <option value="">Selecciona una materia</option>
            {materias.map(fila => <option key={fila.id} value={fila.id}>
              {fila.asignatura}{fila.clave && ` · ${fila.clave}`} · {fila.plan}{fila.clave_plan && ` · ${fila.clave_plan}`}
            </option>)}
          </select>
        </label>
      )}
      {materia && estado && opciones && (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--ui-borde)] bg-[var(--ui-suave)] p-3 text-sm lg:grid-cols-4">
            <div><dt>Final ordinaria</dt><dd className="font-semibold">{notaVisible(materia.final_ordinaria)}</dd>
              {cicloOrdinario && <dd className="text-xs text-[var(--ui-secundario)]">{formatCicloEscolar(cicloOrdinario)}</dd>}</div>
            <div><dt>Extraordinario 1</dt><dd className="font-semibold">{notaVisible(estado.primera)}</dd>
              {estado.primera != null && cicloPrimerExtra && <dd className="text-xs text-[var(--ui-secundario)]">
                {formatCicloEscolar(cicloPrimerExtra)}
              </dd>}</div>
            <div><dt>Extraordinario 2</dt><dd className="font-semibold">{notaVisible(estado.segunda)}</dd>
              {estado.segunda != null && cicloSegundoExtra && <dd className="text-xs text-[var(--ui-secundario)]">
                {formatCicloEscolar(cicloSegundoExtra)}
              </dd>}</div>
            <div className="min-w-0"><dt>Recursamiento</dt><dd className="break-words font-semibold">{materia.recursamiento
              ? `${materia.recursamiento.ciclo} · ${materia.recursamiento.grupo} · ${notaVisible(materia.recursamiento.nota)}`
              : 'Sin inscripción'}</dd></div>
          </dl>
          {estado.bloqueo ? (
            <div className="space-y-3 text-sm text-[var(--ui-secundario)]">
              <p>{estado.bloqueo}</p>
              {!!estado.historial_por_revisar?.length && (
                <details className="rounded-lg border border-[var(--ui-borde)] p-3">
                  <summary className="cursor-pointer font-semibold text-[var(--ui-texto)]">
                    Ver registros históricos ({estado.historial_por_revisar.length})
                  </summary>
                  <ul className="mt-2 divide-y divide-[var(--ui-borde)]">
                    {estado.historial_por_revisar.map(registro => (
                      <li key={registro.id} className="py-2">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="font-semibold text-[var(--ui-texto)]">{registro.tipo.replace(/_/g, ' ')}</span>
                          <span>{[registro.ciclo, registro.tipo_periodo].filter(Boolean).join(' · ')}</span>
                          <span>{registro.calificacion == null ? 'Sin calificación' : `Calificación ${notaVisible(registro.calificacion)}`}</span>
                        </div>
                        <p className="mt-1">{registro.detalle}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                {numero ? <button className="ui-boton ui-boton-secundario" type="button" aria-expanded={accion === 'extraordinario'}
                  disabled={consultando || guardando || !!errorConsulta}
                  onClick={() => { if (accion !== 'extraordinario' || cambioDeIntento) solicitarSalida(() => limpiarFormulario('extraordinario')); }}>
                  Capturar extraordinario {numero}
                </button> : <p className="text-sm text-[var(--ui-secundario)]">{opciones.motivoExtraordinario}</p>}
              </div>
              <div>
                {puedeRecursar ? <button className="ui-boton ui-boton-secundario" type="button" aria-expanded={accion === 'recursamiento'}
                  disabled={consultando || guardando || !!errorConsulta}
                  onClick={() => { if (accion !== 'recursamiento') solicitarSalida(() => limpiarFormulario('recursamiento')); }}>
                  Inscribir a recursamiento
                </button> : <p className="text-sm text-[var(--ui-secundario)]">{opciones.motivoRecursamiento}</p>}
              </div>
            </div>
          )}
          {errorGuardado && <p role="alert" className="text-sm font-medium text-[var(--ui-error-texto)]">{errorGuardado}</p>}
          {cambioDeIntento && <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm">El extraordinario {intentoElegido} ya no está disponible. La captura pendiente no se aplicará a otro intento.</p>
            <button type="button" className="ui-boton ui-boton-secundario" onClick={() => solicitarSalida(() => limpiarFormulario())}>
              Cerrar captura pendiente
            </button>
          </div>}
          {((accion === 'extraordinario' && numero && !cambioDeIntento) || (accion === 'recursamiento' && puedeRecursar)) && (
            <form onSubmit={guardar} className="space-y-3 border-t border-[var(--ui-borde)] pt-4">
              {accion === 'extraordinario' ? (
                <div className="flex flex-wrap items-end gap-3">
                  <SelectorCicloModulo ciclos={ciclosExtraordinario} cicloId={cicloExtraordinarioId}
                    disabled={guardando || consultando} label="Ciclo escolar del extraordinario"
                    onChange={setCicloExtraordinarioId} />
                  <label className="grid max-w-52 gap-1 text-sm font-semibold">
                    Calificación final del extraordinario {numero}
                    <input className="ui-campo" type="number" min={0} max={10} step="any" inputMode="decimal"
                      required={!np} disabled={np || guardando} value={np ? '' : nota} onChange={evento => setNota(evento.target.value)} />
                  </label>
                  <label className="flex min-h-10 items-center gap-2 text-sm">
                    <input type="checkbox" checked={np} disabled={guardando} onChange={evento => setNp(evento.target.checked)} />
                    No presentó (NP)
                  </label>
                </div>
              ) : (
                <>
                  {cargandoGrupos && <p role="status" className="text-sm">Consultando grupos disponibles…</p>}
                  {errorGrupos && <EstadoError mensaje={errorGrupos} onReintentar={() => actualizar(n => n + 1)} />}
                  {!cargandoGrupos && !errorGrupos && grupos.length === 0 && (
                    <p className="text-sm text-[var(--ui-secundario)]">No hay un grupo compatible. Revisa que la materia esté asignada a un grupo activo del mismo plan en un ciclo posterior.</p>
                  )}
                  {grupos.length > 0 && (
                    <label className="grid max-w-2xl gap-1 text-sm font-semibold">
                      Ciclo y grupo de destino
                      <select className="ui-campo w-full" required value={grupoId} disabled={guardando || cargandoGrupos || !!errorGrupos}
                        onChange={evento => setGrupoId(evento.target.value)}>
                        <option value="">Selecciona un grupo</option>
                        {grupos.map(grupo => <option key={grupo.id} value={grupo.id}>
                          {[grupo.ciclo, grupo.tipo_periodo, grupo.grupo, grupo.turno].filter(Boolean).join(' · ')}
                        </option>)}
                      </select>
                    </label>
                  )}
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="ui-boton ui-boton-secundario" disabled={guardando}
                  onClick={() => solicitarSalida(() => limpiarFormulario())}>Cancelar</button>
                <button type="submit" className="ui-boton ui-boton-primario"
                  disabled={guardando || consultando || !!errorConsulta || (accion === 'extraordinario'
                    ? !cicloExtraValido || (!nota && !np) : !grupoId || cargandoGrupos || !!errorGrupos || !grupos.some(grupo => grupo.id === grupoId))}>
                  {guardando ? 'Guardando…' : accion === 'extraordinario' ? 'Guardar extraordinario' : 'Inscribir solo esta materia'}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
