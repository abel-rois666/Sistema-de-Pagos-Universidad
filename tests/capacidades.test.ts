import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puedeAccederRuta, puedeCobrar, ROLES_CUMPLEANIOS, ROLES_REPORTES_ACADEMICOS } from '../src/app/capacidades';
import { menuActivo, menuAplicacion } from '../src/app/menuAplicacion';
import { tareasInicio } from '../src/app/inicioCatalogo';
import { tituloRuta } from '../src/app/titulosRutas';

test('caja cobra y consulta finanzas sin habilitar administración académica', () => {
  assert.equal(puedeCobrar('CAJERO'), true);
  assert.equal(puedeAccederRuta('CAJERO','/control-ingresos/registrar'), true);
  for (const ruta of ['/usuarios','/calificaciones','/grupos','/alumnos','/rh/evaluacion']) assert.equal(puedeAccederRuta('CAJERO',ruta), false);
});

test('el encabezado identifica subrutas y el inicio según el área', () => {
  assert.equal(tituloRuta('/control-ingresos/consultar'), 'Control de ingresos');
  assert.equal(tituloRuta('/control-ingresos/registrar'), 'Control de ingresos');
  assert.equal(tituloRuta('/', 'CAJERO'), 'Control Financiero');
  assert.equal(tituloRuta('/', 'COORDINADOR CONTROL ESCOLAR'), 'Inicio');
  assert.equal(tituloRuta('/rh/evaluacion'), 'Evaluación NOM-035');
  assert.equal(tituloRuta('/reportes-escolares?vista=boletas'), 'Generador de boletas');
  assert.equal(tituloRuta('/reportes-escolares?vista=egresados'), 'Reporte de egresados');
  assert.equal(tituloRuta('/reportes-escolares?vista=desconocida'), 'Reportes escolares');
});
test('los accesos compartidos permiten consultar recibos sin autorizar un cobro', () => {
  assert.equal(puedeAccederRuta('COORDINADOR CONTROL ESCOLAR','/control-ingresos/consultar'), true);
  assert.equal(puedeCobrar('COORDINADOR CONTROL ESCOLAR'), false);
  assert.equal(puedeAccederRuta('DOCENTE','/calificaciones'), true);
  assert.equal(puedeAccederRuta('DOCENTE','/ficha-alumno'), false);
  assert.equal(puedeAccederRuta(null,'/'), false);
});

test('Reportes Académicos conserva acceso y aparece en el área correspondiente al perfil', () => {
  assert.deepEqual([...ROLES_REPORTES_ACADEMICOS], [
    'ADMINISTRADOR',
    'COORDINADOR ACADEMICO',
    'COORDINADOR CONTROL ESCOLAR',
  ]);
  for (const rol of ['ADMINISTRADOR', 'COORDINADOR ACADEMICO', 'COORDINADOR CONTROL ESCOLAR']) {
    assert.equal(puedeAccederRuta(rol, '/reportes-academicos'), true);
  }
  for (const rolDenegado of ['CAJERO', 'DOCENTE', 'COORDINADOR FINANCIERO', 'COORDINADOR RECURSOS HUMANOS']) {
    assert.equal(puedeAccederRuta(rolDenegado, '/reportes-academicos'), false);
  }

  assert.equal(tituloRuta('/reportes-academicos'), 'Reportes académicos');

  for (const [rol, area, rutaArea] of [
    ['ADMINISTRADOR', 'academico', '/control-academico'],
    ['COORDINADOR ACADEMICO', 'academico', '/control-academico'],
  ] as const) {
    const menu = menuAplicacion(rol);
    const seccion = menu.find(m => m.path === rutaArea);
    assert.ok(seccion?.children?.some(h => h.path === '/reportes-academicos'));
    assert.equal(menuActivo(menu, '/reportes-academicos')?.path, rutaArea);
    assert.ok(tareasInicio(rol, area).some(t => t.ruta === '/reportes-academicos'));
  }

  const menuCajero = menuAplicacion('CAJERO');
  assert.equal(
    menuCajero.some(m => m.path === '/reportes-academicos' || m.children?.some(h => h.path === '/reportes-academicos')),
    false
  );
});

test('Coordinación Académica reúne el padrón y sus funciones previas en Control Académico, sin Estadística 911', () => {
  const rol = 'COORDINADOR ACADEMICO';
  const menu = menuAplicacion(rol);
  assert.deepEqual(menu.map(item => item.path), ['/dashboard', '/control-academico', '/comunidad']);
  const tareas = tareasInicio(rol, 'academico').map(tarea => tarea.ruta);
  assert.deepEqual(tareas.slice(0, 4), ['/alumnos', '/horarios', '/calendarios', '/planes-estudio']);
  assert.deepEqual(new Set(tareas), new Set(['/alumnos', '/horarios', '/calendarios', '/planes-estudio', '/grupos', '/calificaciones', '/docentes', '/reportes-academicos']));
  assert.deepEqual(new Set(menu[1].children?.map(item => item.path)), new Set(tareas));
  for (const ruta of ['/control-academico', '/ficha-alumno', ...tareas]) {
    assert.equal(puedeAccederRuta(rol, ruta), true, ruta);
    assert.equal(menuActivo(menu, ruta)?.path, '/control-academico', ruta);
  }
  for (const ruta of ['/estadistica-911', '/estadistica-911/historico', '/inscripciones', '/certificacion', '/herramientas-escolares']) {
    assert.equal(puedeAccederRuta(rol, ruta), false, ruta);
  }
  assert.deepEqual(tareasInicio(rol, undefined, '911'), []);
  assert.deepEqual(tareasInicio(rol, 'escolar'), []);
  assert.ok(tareasInicio(rol, 'comunidad').some(tarea => tarea.ruta === '/cumpleanios'));
  assert.equal(puedeAccederRuta(rol, '/control-escolar'), true);
});

test('Estadística 911 se limita a Administración y Coordinación de Control Escolar', () => {
  for (const otroRol of ['ADMINISTRADOR', 'COORDINADOR CONTROL ESCOLAR']) {
    assert.equal(puedeAccederRuta(otroRol, '/estadistica-911'), true);
    assert.equal(tareasInicio(otroRol, undefined, '911')[0]?.ruta, '/estadistica-911');
  }
  for (const otroRol of ['COORDINADOR ACADEMICO','COORDINADOR FINANCIERO','COORDINADOR RECURSOS HUMANOS','CAJERO','DOCENTE']) {
    assert.equal(puedeAccederRuta(otroRol, '/estadistica-911'), false);
    assert.equal(puedeAccederRuta(otroRol, '/estadistica-911/historico'), false);
    assert.deepEqual(tareasInicio(otroRol, undefined, '911'), []);
    const menu = menuAplicacion(otroRol).flatMap(item => [item, ...(item.children || [])]);
    assert.ok(menu.every(item => item.path !== '/estadistica-911'));
  }
});

test('Comunidad Universitaria y Cumpleaños respetan exactamente los 5 roles y aíslan STAFF COMUNICACION', () => {
  assert.deepEqual([...ROLES_CUMPLEANIOS], [
    'ADMINISTRADOR',
    'COORDINADOR RECURSOS HUMANOS',
    'COORDINADOR CONTROL ESCOLAR',
    'COORDINADOR ACADEMICO',
    'STAFF COMUNICACION',
  ]);
  for (const rol of ROLES_CUMPLEANIOS) {
    assert.equal(puedeAccederRuta(rol, '/cumpleanios'), true, rol);
    assert.equal(puedeAccederRuta(rol, '/comunidad'), true, rol);
  }
  for (const rolDenegado of ['CAJERO', 'DOCENTE', 'COORDINADOR FINANCIERO']) {
    assert.equal(puedeAccederRuta(rolDenegado, '/cumpleanios'), false, rolDenegado);
    assert.equal(puedeAccederRuta(rolDenegado, '/comunidad'), false, rolDenegado);
  }
  for (const rutaBloqueada of ['/', '/dashboard', '/alumnos', '/docentes', '/rh', '/usuarios', '/plan-pagos', '/control-ingresos']) {
    assert.equal(puedeAccederRuta('STAFF COMUNICACION', rutaBloqueada), false, rutaBloqueada);
  }
  assert.equal(tituloRuta('/cumpleanios'), 'Cumpleaños y felicitaciones');
  assert.equal(tituloRuta('/comunidad'), 'Comunidad Universitaria');
});
