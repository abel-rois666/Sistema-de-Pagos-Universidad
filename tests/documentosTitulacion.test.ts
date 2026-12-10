import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AlumnoPrograma, FichaTitulacion } from '../src/types';
import { datosRegistroActa, fundamentoPredeterminadoActa, iniciarDatosActa, INSTITUCION_TITULACION, revisarDocumentoTitulacion,
  type AlumnoDocumento } from '../src/titulacion/documentos/dominio';
import { encuadrarFoto, ENCUADRE_INICIAL, MARCO_ACTA, MARCO_TITULO } from '../src/titulacion/documentos/fotografia';
import { esRutaRevisionDocumento, leerRevisionDocumento, rutaRevisionCatalogo, rutaRevisionDocumento } from '../src/titulacion/documentos/navegacion';
import { cotejarTituloLote, detectarFoliosDuplicados, puedePrepararVersion, sugerirFotosPorFolio, type FilaLoteTitulo } from '../src/titulacion/documentos/loteTitulos';
import { esFechaDocumento, urlConsultaTituloSiged, type TituloAutenticado } from '../src/titulacion/documentos/xmlTitulo';

const alumno: AlumnoDocumento = {
  id: 'alumno-ficticio', nombres: 'María', apellido_paterno: 'Prueba', apellido_materno: 'Ejemplo',
  nombre_completo: 'PRUEBA EJEMPLO MARÍA', matricula: 'SIM-001', curp: 'PEEM010101MMCJRR01',
};
const programa: AlumnoPrograma = {
  id: 'programa-ficticio', alumno_id: alumno.id, plan_id: 'plan-ficticio', estatus: 'TITULADO', fecha_inscripcion: '', created_at: '',
  planes_estudio: { id: 'plan-ficticio', clave_legado: 'PLE', nombre: '2023', rvoe: '000987', fecha_rvoe: '2020-02-24',
    estatus: 'ACTIVO', created_at: '', carreras: { id: 'carrera', nombre: 'Ejemplo', clave: '000015', nivel_educativo: 'Licenciatura', activo: true } },
};
const ficha = {
  alumno_id: alumno.id, alumno_programa_id: programa.id, libro: 1, foja: 27, folio_control: 'L-001-0027',
  modalidad: 'Alto rendimiento académico', fecha_exencion: '2026-05-10', fecha_examen: null,
} as FichaTitulacion;
const xml: TituloAutenticado = {
  folioControl: 'L-001-0027', folioDigital: '000123', fechaAutenticacion: '2026-06-10T17:10:00',
  numeroCertificadoAutoridad: '0001', institucion: INSTITUCION_TITULACION, claveInstitucion: '000100',
  carrera: 'LICENCIATURA EN EJEMPLO', claveCarrera: '000015', rvoe: '000987', nombre: 'MARÍA PRUEBA EJEMPLO',
  curp: alumno.curp!, fechaExpedicion: '2026-05-12', entidadExpedicion: 'MÉXICO', idModalidad: '2',
  modalidad: 'POR PROMEDIO', fechaExamen: '', fechaExencion: '2026-05-10', firmantes: [{ nombre: 'Autoridad ficticia', cargo: 'Rectoría' }],
};
const config = { claveInstitucion: '000100', directorNombre: 'Autoridad ficticia', directorCargo: 'Rectoría' };
const acta = { ...iniciarDatosActa(config), lugar: 'Lugar ficticio', hora: '11:30', fundamento: 'Fundamento de ejemplo' };

test('la consulta directa de SIGED usa el folio digital como un segmento de la ruta', () => {
  assert.equal(urlConsultaTituloSiged(xml.folioDigital), 'https://www.siged.sep.gob.mx/titulos/autenticacion/000123');
  const url = new URL(urlConsultaTituloSiged('FOLIO/1?dato=#valor'));
  assert.equal(url.pathname, '/titulos/autenticacion/FOLIO%2F1%3Fdato%3D%23valor');
  assert.equal(url.search, '');
  assert.equal(url.hash, '');
});

test('el lote identifica la ficha por programa y folio, y deja pendientes las asociaciones ambiguas', () => {
  const otroPrograma = { ...programa, id: 'otro-programa' };
  const otraFicha = { ...ficha, id: 'otra-ficha', alumno_programa_id: otroPrograma.id, folio_control: 'L-002-0030' };
  const cotejar = (datos: TituloAutenticado, fichas: FichaTitulacion[]) =>
    cotejarTituloLote(datos, alumno, [otroPrograma, programa], fichas, config.claveInstitucion);
  const exacta = cotejar(xml, [otraFicha, ficha]);
  assert.equal(exacta.expediente?.programa.id, programa.id);
  assert.deepEqual(exacta.observaciones, []);
  assert.ok(cotejar(xml, [{ ...otraFicha, folio_control: xml.folioControl }, ficha]).motivo);
  assert.ok(cotejar(xml, [ficha, { ...ficha, id: 'duplicada', folio_control: 'otro' }]).motivo);
  assert.ok(cotejar(xml, [{ ...ficha, archivado_en: '2026-06-03' }]).motivo);
  assert.ok(cotejar({ ...xml, rvoe: 'distinto' }, [ficha]).motivo);
  const discrepancia = cotejarTituloLote({ ...xml, folioControl: 'OTRO' }, alumno, [programa], [ficha], config.claveInstitucion);
  assert.deepEqual(discrepancia.observaciones?.map(o => o.campo), ['Folio de control']);
});

test('el lote separa las versiones y propone fotos solo con un nombre inequívoco', () => {
  const fila: FilaLoteTitulo = { id: 'primera', archivo: 'ejemplo.xml', xml: { nombre: 'ejemplo.xml', datos: xml, texto: '' },
    revisadas: [], exportadas: [], cotejo: cotejarTituloLote(xml, alumno, [programa], [ficha], config.claveInstitucion) };
  const foto = new File([], `${xml.folioControl.toLowerCase()}.jpg`), otra = new File([], `${xml.folioControl}.png`);
  assert.equal(sugerirFotosPorFolio([fila], [new File([], 'IMG_001.jpg')]).size, 0);
  assert.equal(sugerirFotosPorFolio([fila], [foto]).get(fila.id), foto);
  assert.equal(sugerirFotosPorFolio([fila], [foto, otra]).size, 0);
  assert.equal(puedePrepararVersion(fila, 'impresion', false), true);
  assert.equal(puedePrepararVersion(fila, 'digital', false), false);
  assert.equal(puedePrepararVersion({ ...fila, foto: { archivo: foto, encuadre: ENCUADRE_INICIAL } }, 'digital', false), true);
  const repetido = { ...fila, id: 'segundo', xml: { ...fila.xml!, datos: { ...xml, folioControl: 'DISTINTO' } } };
  assert.deepEqual(detectarFoliosDuplicados([fila, repetido]), new Set(['primera', 'segundo']));
  assert.equal(puedePrepararVersion(fila, 'impresion', true), false);
});

test('la representación gráfica exige coincidencia de alumno, programa, folio y modalidad', () => {
  assert.deepEqual(revisarDocumentoTitulacion('titulo', 'digital', alumno, programa, ficha, xml, true, acta, config), []);
  const distinto = { ...xml, folioControl: 'OTRO', curp: 'OTRO', claveCarrera: '15', fechaExencion: '2026-05-11' };
  assert.deepEqual(revisarDocumentoTitulacion('titulo', 'digital', alumno, programa, ficha, distinto, true, acta, config).map(o => o.campo),
    ['CURP', 'Clave de carrera', 'Folio de control', 'Fecha de exención']);
  const sinPrograma = { ...ficha, alumno_programa_id: null };
  assert.deepEqual(revisarDocumentoTitulacion('titulo', 'digital', alumno, programa, sinPrograma, xml, true, acta, config).map(o => o.campo),
    ['Asociación']);
});

test('el acta se basa en fecha del expediente y exige jurado solo en examen', () => {
  assert.deepEqual(revisarDocumentoTitulacion('acta', 'impresion', alumno, programa, ficha, null, false, acta, config), []);
  const examen = { ...ficha, modalidad: 'Tesina', fecha_examen: '2026-05-11' };
  assert.equal(datosRegistroActa(examen).fecha, '2026-05-11');
  const pendientes = revisarDocumentoTitulacion('acta', 'impresion', alumno, programa, examen, null, false, acta, config);
  assert.equal(pendientes.length, 5);
  assert.ok(pendientes.some(o => o.campo === 'Presidencia del jurado'));
  const jurado = { ...acta, tema: 'Tema ficticio', resultado: 'Resultado ficticio', presidente: 'Persona A', secretario: 'Persona B', vocal: 'Persona C' };
  assert.deepEqual(revisarDocumentoTitulacion('acta', 'impresion', alumno, programa, examen, null, false, jurado, config), []);
  assert.equal(revisarDocumentoTitulacion('acta', 'impresion', alumno, programa, examen, null, false, { ...jurado, vocal: jurado.presidente }, config)[0].campo, 'Jurado');
  const sinVistoBueno = { ...jurado, autoridad: '', cargoAutoridad: '' };
  for (const tipoActa of [ficha, examen]) {
    assert.deepEqual(revisarDocumentoTitulacion('acta', 'impresion', alumno, programa, tipoActa, null, false, sinVistoBueno, config).map(o => o.campo),
      ['Persona que da el visto bueno', 'Cargo de quien da el visto bueno']);
  }
});

test('los valores iniciales del acta respetan la modalidad y el nivel educativo', () => {
  assert.equal(fundamentoPredeterminadoActa('Rendimiento Académico', 'LICENCIATURA'), 'Artículo 233 (RA)');
  assert.equal(fundamentoPredeterminadoActa(' ALTO RENDIMIENTO ACADÉMICO ', 'ESPECIALIDAD'), 'Artículo 235 (ARA)');
  assert.equal(fundamentoPredeterminadoActa('Por estudios de posgrados', 'LICENCIATURA'), 'Artículo 223');
  assert.equal(fundamentoPredeterminadoActa('Tesis', 'LICENCIATURA'), 'Artículo 196');
  assert.equal(fundamentoPredeterminadoActa('Tesina', 'Especialidad'), 'Artículo 237');
  assert.equal(fundamentoPredeterminadoActa('Tesina', 'LICENCIATURA'), '');
  assert.equal(fundamentoPredeterminadoActa('Experiencia laboral', 'LICENCIATURA'), '');
  const inicial = iniciarDatosActa({ directorNombre: 'Persona Ficticia', directorCargo: 'Rectora' }, ficha.modalidad, 'LICENCIATURA');
  assert.equal(inicial.lugar, 'Ciudad de México');
  assert.equal(inicial.hora, '');
  assert.equal(inicial.autoridad, 'Persona Ficticia');
  assert.equal(inicial.cargoAutoridad, 'Rectora');
  assert.equal(inicial.fundamento, 'Artículo 235 (ARA)');
});

test('el borrador identifica el origen de cada pendiente y muestra los valores para cotejarlos', () => {
  const sinFolio = { ...ficha, folio_control: '', libro: 0, foja: 0 };
  assert.equal(datosRegistroActa(sinFolio).libro, '000');
  assert.equal(datosRegistroActa(sinFolio).foja, '0000');
  const pendientes = revisarDocumentoTitulacion('titulo', 'digital', alumno, programa, sinFolio, xml, false, acta, { claveInstitucion: '000010' });
  assert.deepEqual(pendientes, [
    { campo: 'Fotografía para la versión digital', origen: 'foto', expediente: 'Pendiente de capturar' },
    { campo: 'Clave de institución', origen: 'configuracion', expediente: '000010', xml: '000100' },
    { campo: 'Folio de control', origen: 'expediente', expediente: '', xml: 'L-001-0027' },
  ]);
});

test('los accesos de corrección conservan la sección, el alumno y el programa', () => {
  const alumnoId = '11111111-1111-4111-8111-111111111111';
  const programaId = '22222222-2222-4222-8222-222222222222';
  for (const seccion of ['titulacion', 'datos_generales'] as const) {
    const [ruta, parametros] = rutaRevisionDocumento(alumnoId, programaId, seccion).split('?');
    assert.equal(ruta, '/ficha-alumno');
    assert.deepEqual(leerRevisionDocumento(parametros), { alumnoId, programaId, seccion });
    assert.equal(esRutaRevisionDocumento(ruta, parametros), true);
    assert.equal(esRutaRevisionDocumento(ruta, parametros.replace(alumnoId, 'otro')), false);
  }
  for (const destino of ['/planes-estudio', '/configuracion-app'] as const) {
    const [ruta, parametros] = rutaRevisionCatalogo(destino).split('?');
    assert.equal(ruta, destino);
    assert.equal(esRutaRevisionDocumento(ruta, parametros), true);
    assert.equal(esRutaRevisionDocumento(ruta, ''), false);
  }
});

test('la foto solo es obligatoria en la versión digital de cada documento', () => {
  for (const tipo of ['titulo', 'acta'] as const) {
    const adjunto = tipo === 'titulo' ? xml : null;
    assert.deepEqual(revisarDocumentoTitulacion(tipo, 'digital', alumno, programa, ficha, adjunto, false, acta, config).map(o => o.campo),
      ['Fotografía para la versión digital']);
    assert.deepEqual(revisarDocumentoTitulacion(tipo, 'digital', alumno, programa, ficha, adjunto, true, acta, config), []);
    assert.deepEqual(revisarDocumentoTitulacion(tipo, 'impresion', alumno, programa, ficha, adjunto, false, acta, config), []);
  }
  assert.deepEqual(revisarDocumentoTitulacion('titulo', 'impresion', alumno, programa, ficha, null, false, acta, config).map(o => o.campo),
    ['XML autenticado']);
});

test('el recorte cubre todo el marco al girar, desplazar o ampliar la foto', () => {
  for (const marco of [MARCO_TITULO, MARCO_ACTA]) for (const [ancho, alto] of [[900, 500], [630, 906], [1000, 1000]]) {
    for (const rotacion of [0, 12, -31, 45, -90, 90, 135, -180, 180]) for (const aumento of [1, 2.75]) {
      for (const [horizontal, vertical] of [[0, 100], [50, 50], [100, 0], [100, 100]]) {
        const r = encuadrarFoto(ancho, alto, marco, { aumento, horizontal, vertical, rotacion });
        const cos = Math.cos(r.angulo), sen = Math.sin(r.angulo);
        for (const [x, y] of [[0, 0], [marco.ancho, 0], [0, marco.alto], [marco.ancho, marco.alto]]) {
          const dx = x - r.centroX, dy = y - r.centroY;
          assert.ok(Math.abs((cos * dx + sen * dy) / r.escala) <= ancho / 2 + 1e-8);
          assert.ok(Math.abs((-sen * dx + cos * dy) / r.escala) <= alto / 2 + 1e-8);
        }
      }
    }
  }
  const ajustado = encuadrarFoto(900, 500, MARCO_TITULO, { ...ENCUADRE_INICIAL, horizontal: 100 });
  assert.ok(Math.abs(ajustado.centroX + (900 * ajustado.escala) / 2 - MARCO_TITULO.ancho) < 1e-8);
  const girado = encuadrarFoto(900, 500, MARCO_TITULO, { ...ENCUADRE_INICIAL, rotacion: 90 });
  assert.ok(Math.abs(girado.escala - 60 / 500) < 1e-8);
  assert.equal(girado.angulo, Math.PI / 2);
  assert.equal(esFechaDocumento('2026-02-29'), false);
  assert.equal(esFechaDocumento('2024-02-29'), true);
});
