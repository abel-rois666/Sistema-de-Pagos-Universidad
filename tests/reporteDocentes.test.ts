import assert from 'node:assert/strict';
import test from 'node:test';
import type { FormacionPersonal } from '../src/personal/types';
import type { Docente } from '../src/types';
import {
  COLUMNAS_REPORTE_DOCENTES, detalleReporteDocente, filtrarDocentesReporte, prepararPdfReporteDocentes,
} from '../src/reportes/reporteDocentes';

const docentes: Docente[] = [
  { id: '1', nombre_completo: 'PÉREZ ORTIZ ANA', estatus: 'inactivo', clave_legado: 'PF001', email: '', rfc: '', curp: '' },
  { id: '2', nombre_completo: 'ÁVILA LÓPEZ LUZ', estatus: 'ACTIVO', clave_legado: 'PF002', email: 'ficticio@example.test', rfc: '', curp: '' },
  { id: '3', nombre_completo: 'LARA BAUTISTA EVA', estatus: 'activo', clave_legado: 'PF003', email: '', rfc: '', curp: '' },
];

test('el reporte filtra por habilitación docente y ordena por nombre antes de paginar', () => {
  assert.deepEqual(filtrarDocentesReporte(docentes, ['activos', 'noActivos'], 'asc').map(d => d.id), ['2', '3', '1']);
  assert.deepEqual(filtrarDocentesReporte(docentes, ['activos'], 'desc').map(d => d.id), ['3', '2']);
  assert.deepEqual(filtrarDocentesReporte(docentes, ['noActivos'], 'asc').map(d => d.id), ['1']);
  assert.deepEqual(filtrarDocentesReporte(docentes, [], 'asc'), []);
});

test('la formación del reporte muestra solo nivel y carrera del registro principal sin archivar', () => {
  const formacion: FormacionPersonal = {
    id: 'ficticia', nivel: 'Maestría', programa: 'Educación', institucion: '', situacion: '',
    cedula: '', fecha_titulacion: null, principal: true, archivado: false,
  };
  const perfil = {
    datos: { nombre_completo: docentes[1].nombre_completo, telefono: ' 5550100203 ' },
    academicos: [{ ...formacion, programa: 'Archivada', archivado: true }, { ...formacion, programa: 'Secundaria', principal: false }, formacion],
  };
  assert.deepEqual(detalleReporteDocente(perfil), { telefono: '5550100203', formacion: 'Maestría · Educación' });
  assert.equal(detalleReporteDocente({ ...perfil, academicos: perfil.academicos.slice(0, 2) }).formacion, '');
});

test('el PDF con solo nombre abarca todas las páginas y no incluye los campos ocultos', async () => {
  const filas = Array.from({ length: 75 }, (_, i) => ({
    ...docentes[1], id: String(i + 1), nombre_completo: `DOCENTE DE ENSAYO ${i + 1}`,
  }));
  const detalle = { telefono: '5550100203', formacion: 'Maestría · Educación' };
  const pdf = await prepararPdfReporteDocentes(filas, [COLUMNAS_REPORTE_DOCENTES[0]], new Map([['1', detalle]]), 'Docentes activos');
  const texto = pdf.output();
  assert.ok(pdf.getNumberOfPages() > 1);
  assert.match(texto, /Docente de Ensayo 75/i);
  assert.doesNotMatch(texto, /ficticio@example\.test|5550100203|Maestría/);
});
