import { useState } from 'react';
import { History, X } from 'lucide-react';
import { consultarHistorialInscripciones } from '../../services/historialInscripcionesService';
import type { IngresoPrograma, ProgramaTrayectoria } from '../../services/trayectoriaAlumnoService';
import { proponerIngresoProgramaDesdeHistorial, type PropuestaIngresoPrograma } from '../../inscripciones/fechaPropuesta';
import type { CandidatoInscripcion, InscripcionCiclo } from '../../inscripciones/types';
import type { CicloEscolar } from '../../types';
import AyudaContextual from '../ui/AyudaContextual';

/** Consulta el primer ciclo cursado con calificaciones para sugerir ciclo y fecha de ingreso al programa. */
export default function ProponerIngresoTrayectoria({
  alumnoId,
  alumnoNombre,
  matricula,
  programa,
  edicionActual,
  inscripciones,
  ciclos,
  ocupado,
  onAplicar,
}: {
  alumnoId: string;
  alumnoNombre: string;
  matricula: string;
  programa: ProgramaTrayectoria;
  edicionActual: IngresoPrograma;
  inscripciones: InscripcionCiclo[];
  ciclos: CicloEscolar[];
  ocupado: boolean;
  onAplicar: (propuesta: { cicloId: string; fecha: string }) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [propuesta, setPropuesta] = useState<PropuestaIngresoPrograma | null>(null);
  const [revisado, setRevisado] = useState(false);

  const tipoPeriodo = programa.planes_estudio?.tipo_periodo || '';
  const nombreCiclo = (id: string | null) => {
    const c = ciclos.find(x => x.id === id);
    return c ? `${c.nombre} · ${c.tipo_periodo}` : id ? 'Ciclo no disponible' : 'Sin ciclo';
  };
  const reemplazaPrevio = Boolean(edicionActual.ciclo_id || edicionActual.fecha);

  async function consultar() {
    setAbierto(true);
    setBusy(true);
    setError('');
    setPropuesta(null);
    setRevisado(false);
    try {
      const candidato: CandidatoInscripcion = {
        alumno_programa_id: programa.id,
        alumno_id: alumnoId,
        matricula,
        nombre: alumnoNombre,
        plan_id: programa.plan_id,
        programa: programa.planes_estudio?.nombre || 'Programa',
        tipo_periodo: tipoPeriodo,
        modalidad: '',
        grado_sugerido: '',
        total_periodos: null,
        estatus_programa: programa.estatus,
        historico: false,
        compatible: true,
        grupos: [],
        fuentes: [],
        inscripcion: null,
      };
      const historias = await consultarHistorialInscripciones([candidato]);
      const h = historias.find(x => x.alumno_programa_id === programa.id);
      if (!h) {
        setPropuesta({
          ciclo: null,
          fecha: null,
          materias: 0,
          motivo: 'No hay historial verificable para este programa.',
        });
        return;
      }
      setPropuesta(
        proponerIngresoProgramaDesdeHistorial(
          {
            alumno_programa_id: programa.id,
            alumno_id: alumnoId,
            plan_id: programa.plan_id,
            tipo_periodo: tipoPeriodo,
          },
          h,
          inscripciones,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function aplicar() {
    if (!propuesta?.ciclo || !propuesta.fecha) return;
    onAplicar({ cicloId: propuesta.ciclo.id, fecha: propuesta.fecha });
    setAbierto(false);
  }

  return (
    <div className="ic-proponer-fecha">
      <div className="ic-proponer-fecha-fila">
        <button
          type="button"
          disabled={ocupado || busy || !tipoPeriodo}
          onClick={() => void consultar()}
        >
          <History size={15} aria-hidden="true" />
          Revisar fechas desde calificaciones
        </button>
        <AyudaContextual
          etiqueta="Propuesta de ingreso desde calificaciones"
          texto="Busca el ciclo más antiguo con materias calificadas de este mismo alumno y plan para sugerir el ciclo y la fecha de inicio aproximada. No guarda cambios automáticamente."
        />
      </div>

      {abierto && (
        <div
          className="ic-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Revisar ingreso propuesto desde calificaciones"
        >
          <section className="ic-dialog">
            <header>
              <div>
                <small>TRAYECTORIA / {programa.planes_estudio?.clave_legado || 'PROGRAMA'} · {tipoPeriodo}</small>
                <h2>Propuesta de ingreso desde calificaciones</h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar propuesta de ingreso"
                onClick={() => setAbierto(false)}
              >
                <X size={20} />
              </button>
            </header>
            <div className="ic-body">
              <p className="ic-nota">
                Toma el inicio del ciclo más antiguo con calificaciones del mismo alumno y plan. Al aplicar,
                la calidad del antecedente se sugiere como <strong>Aproximado y revisado</strong> y la fecha
                queda bloqueada para evitar cambios accidentales. Aún no se guarda en la base de datos.
              </p>

              {busy ? (
                <p role="status">Consultando el historial de calificaciones de este programa…</p>
              ) : error ? (
                <p className="ic-aviso" role="alert">{error}</p>
              ) : propuesta ? (
                <>
                  <div className="ic-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Origen</th>
                          <th>Ciclo de ingreso</th>
                          <th>Fecha de ingreso</th>
                          <th>Detalle</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>Formulario actual</strong></td>
                          <td>{nombreCiclo(edicionActual.ciclo_id)}</td>
                          <td>{edicionActual.fecha || 'Sin fecha'}</td>
                          <td>
                            {edicionActual.calidad === 'DOCUMENTADA'
                              ? 'Documentado'
                              : edicionActual.calidad === 'APROXIMADA'
                                ? 'Aproximado y revisado'
                                : 'Pendiente'}
                          </td>
                        </tr>
                        <tr>
                          <td><strong>Propuesta desde calificaciones</strong></td>
                          <td>
                            {propuesta.ciclo
                              ? `${propuesta.ciclo.nombre} · ${propuesta.ciclo.tipo_periodo}`
                              : 'Sin propuesta aplicable'}
                          </td>
                          <td>{propuesta.fecha || 'Revisión manual'}</td>
                          <td>
                            {propuesta.motivo}
                            {propuesta.ciclo && (
                              <small>
                                {propuesta.materias} {propuesta.materias === 1 ? 'materia' : 'materias'} con calificación
                              </small>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {propuesta.ciclo && propuesta.fecha && (
                    <label className="ic-check">
                      <input
                        type="checkbox"
                        checked={revisado}
                        onChange={e => setRevisado(e.target.checked)}
                      />
                      {reemplazaPrevio
                        ? 'Revisé el ciclo y la fecha aproximada provenientes de calificaciones y confirmo reemplazar los valores actuales en el formulario.'
                        : 'Revisé el ciclo y la fecha aproximada provenientes de calificaciones para cargarlos en el formulario.'}
                    </label>
                  )}
                </>
              ) : null}
            </div>
            <footer>
              <button type="button" onClick={() => setAbierto(false)}>Cancelar</button>
              <button
                type="button"
                className="ic-primario"
                disabled={busy || Boolean(error) || !propuesta?.ciclo || !propuesta.fecha || !revisado}
                onClick={aplicar}
              >
                Usar propuesta revisada
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
