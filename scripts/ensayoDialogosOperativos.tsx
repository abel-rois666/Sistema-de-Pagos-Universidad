import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import '../src/index.css';
import ImportarAsignaturas from '../src/components/modals/ImportarAsignaturas';
import ImportarRegistrosCSV from '../src/components/ImportarRegistrosCSV';
import ModalGestionarAlumnosGrupo from '../src/components/modals/ModalGestionarAlumnosGrupo';
import SelectorAsignaturasPreferidas from '../src/components/horarios/SelectorAsignaturasPreferidas';
import CuadriculaHorario from '../src/components/horarios/CuadriculaHorario';
import type { SeccionCuadriculaHorario } from '../src/horarios/cuadricula';
import type { CicloEscolar } from '../src/types';

const parametros = new URLSearchParams(location.search);
document.documentElement.classList.toggle('dark', parametros.has('oscuro'));
const ciclo = { id: 'ciclo-ficticio', nombre: '2027-1', tipo_periodo: 'Cuatrimestral', activo: true } as CicloEscolar;

window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const tabla = url.pathname.split('/').pop();
  const autorizado = (init?.method || 'GET') === 'GET' && tabla === 'grupos';
  const datos = autorizado ? { id: 'grupo-ficticio', codigo: 'G1', grado: '1', turno: 'MATUTINO' } : [];
  return new Response(JSON.stringify(datos), { headers: { 'content-type': 'application/json' } });
};

const cuadrante = {
  id: 'horario-ficticio', titulo: 'Grupo G1', encabezado: ['Grupo G1', 'Ciclo 2027-1'], turno: 'MATUTINO',
  dias: [1, 2, 3, 4, 5], horas: [7], filas: [['07:00–08:00', 'Historia', 'HORA LIBRE', '', '', '']],
  noDisponibles: [[false, false, true, false, false]], totalesDiarios: [1, 0, 0, 0, 0],
  materias: [['HIS-01', '1', 'Historia', 'Docente ficticio']], asincronas: [],
} as SeccionCuadriculaHorario;

function Ensayo() {
  const [modal, setModal] = useState('');
  const [materias, setMaterias] = useState(['historia']);
  const cerrar = () => setModal('');
  return <main className="p-3">
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Abrir diálogos de ensayo">
      {['Importar asignaturas', 'Importar recibos', 'Gestionar alumnos'].map(nombre =>
        <button key={nombre} type="button" className="ui-boton ui-boton-secundario" onClick={() => setModal(nombre)}>{nombre}</button>
      )}
    </nav>
    {modal === 'Importar asignaturas' && <ImportarAsignaturas planId="plan-ficticio" planNombre="Plan ficticio"
      clavesExistentes={[]} onImported={() => {}} onClose={cerrar} />}
    {modal === 'Importar recibos' && <ImportarRegistrosCSV alumnos={[]} ciclos={[ciclo]} activeCiclo={ciclo}
      onImport={() => {}} onClose={cerrar} />}
    <ModalGestionarAlumnosGrupo grupoId="grupo-ficticio" isOpen={modal === 'Gestionar alumnos'} onClose={cerrar} />
    <SelectorAsignaturasPreferidas planes={[{ id: 'plan', nombre: 'Plan ficticio' }]} planIds={['plan']}
      asignaturas={[{ id: 'historia', nombre: 'Historia', clave_legado: 'HIS-01', plan_id: 'plan' },
        { id: 'ingles', nombre: 'Inglés', clave_legado: 'ING-01', plan_id: 'plan' }]}
      asignaturaIds={materias} onAlternar={id => setMaterias(actual => actual.includes(id) ? actual.filter(v => v !== id) : [...actual, id])} />
    <CuadriculaHorario tipo="grupos" secciones={[cuadrante]} />
    <Toaster />
  </main>;
}

createRoot(document.getElementById('root')!).render(<Ensayo />);
