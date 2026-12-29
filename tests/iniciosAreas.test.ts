import test from 'node:test';
import assert from 'node:assert/strict';
import { construirBreadcrumbRuta } from '../src/app/breadcrumbRuta';
import { destinoAlRestaurarSesion, rutaInicialUsuario, usaInicioFinanciero } from '../src/app/inicioUsuario';
import { puedeAccederRuta } from '../src/app/capacidades';
import { rutaRevisionDocumento } from '../src/titulacion/documentos/navegacion';
import {menuAplicacion,menuActivo,destinoActivoMenu} from '../src/app/menuAplicacion';
import {tareasInicio} from '../src/app/inicioCatalogo';
test('inicio explícito por perfil: Caja y Financiero usan el tablero existente; cada perfil abre su dashboard inicial',()=>{
 for(const rol of ['CAJERO','COORDINADOR FINANCIERO']){assert.equal(rutaInicialUsuario(rol),'/');assert.equal(usaInicioFinanciero(rol),true);}
 assert.equal(rutaInicialUsuario('COORDINADOR RECURSOS HUMANOS'),'/rh');
 assert.equal(rutaInicialUsuario('COORDINADOR CONTROL ESCOLAR'),'/control-escolar');
 assert.equal(rutaInicialUsuario('COORDINADOR ACADEMICO'),'/control-academico');
 assert.equal(rutaInicialUsuario('DOCENTE'),'/calificaciones');
 assert.equal(rutaInicialUsuario('STAFF COMUNICACION'),'/cumpleanios');
 assert.equal(rutaInicialUsuario('ADMINISTRADOR'),'/dashboard');
 assert.equal(usaInicioFinanciero('ADMINISTRADOR'),false);
});
test('los submenús financieros respetan exclusiones de Caja sin accesos de inicio redundantes',()=>{
 const caja=menuAplicacion('CAJERO').find(i=>i.name==='Control Financiero')!.children!;
 assert.equal(caja.some(i=>i.path==='/'),false);assert.ok(caja.some(i=>i.path==='/control-ingresos/registrar'));
 assert.equal(caja.some(i=>i.path==='/pagos-adeudos-alumnos'||i.path==='/cobertura-planes-pago'),false);
 assert.ok(menuAplicacion('COORDINADOR FINANCIERO').find(i=>i.name==='Control Financiero')!.children!.some(i=>i.path==='/cobertura-planes-pago'));
 assert.equal(destinoActivoMenu(caja,'/control-ingresos/consultar'),'/control-ingresos/consultar');assert.equal(destinoActivoMenu(caja,'/'),undefined);assert.equal(menuActivo(menuAplicacion('CAJERO'),'/dashboard')?.name,'Control Financiero');
});
test('RH enumera sus operaciones y solo selecciona un hijo activo, sin confundir inicio con resultados',()=>{
 const menu=menuAplicacion('COORDINADOR RECURSOS HUMANOS'),rh=menu.find(i=>i.path==='/rh')!;
 assert.deepEqual(rh.children!.map(i=>i.path),['/rh/personal','/rh/resultados','/rh/planes','/rh/evaluacion']);
 assert.equal(destinoActivoMenu(rh.children!,'/rh/resultados'),'/rh/resultados');assert.equal(destinoActivoMenu(rh.children!,'/rh'),undefined);assert.equal(rh.incluirInicioMovil,false);
 for(const t of tareasInicio('COORDINADOR RECURSOS HUMANOS','rh'))assert.ok(rh.children!.some(i=>i.path===t.ruta));
 assert.equal(tareasInicio('CAJERO','rh').length,0);
});

test('al restaurar la sesión se conserva el enlace autorizado con sus parámetros', () => {
  assert.equal(destinoAlRestaurarSesion('ADMINISTRADOR', '/reportes-escolares', '?vista=documentos-academicos'), null);
  assert.equal(destinoAlRestaurarSesion('COORDINADOR CONTROL ESCOLAR', '/reportes-escolares', '?vista=documentos-academicos'), null);
  assert.equal(destinoAlRestaurarSesion('CAJERO', '/control-ingresos/consultar', '?folio=R-001'), null);
  assert.equal(destinoAlRestaurarSesion('DOCENTE', '/calificaciones/', '?ciclo=actual'), null);
  assert.equal(destinoAlRestaurarSesion('COORDINADOR ACADEMICO', '/horarios', '?ciclo=actual'), null);
  assert.equal(destinoAlRestaurarSesion('COORDINADOR RECURSOS HUMANOS', '/rh/personal', ''), null);
  assert.equal(destinoAlRestaurarSesion('ADMINISTRADOR', '/ruta-inexistente', ''), null);
});

test('la raíz y los enlaces restringidos conservan el destino de cada perfil', () => {
  assert.equal(destinoAlRestaurarSesion('ADMINISTRADOR', '/', ''), '/dashboard');
  assert.equal(destinoAlRestaurarSesion('COORDINADOR CONTROL ESCOLAR', '/', ''), '/control-escolar');
  assert.equal(destinoAlRestaurarSesion('COORDINADOR ACADEMICO', '/', ''), '/control-academico');
  assert.equal(destinoAlRestaurarSesion('COORDINADOR ACADEMICO', '/estadistica-911', ''), '/control-academico');
  assert.equal(destinoAlRestaurarSesion('CAJERO', '/', ''), null);
  assert.equal(destinoAlRestaurarSesion('COORDINADOR RECURSOS HUMANOS', '/', ''), '/rh');
  assert.equal(destinoAlRestaurarSesion('DOCENTE', '/alumnos', ''), '/calificaciones');
  assert.equal(destinoAlRestaurarSesion('STAFF COMUNICACION', '/', ''), '/cumpleanios');
  assert.equal(destinoAlRestaurarSesion('STAFF COMUNICACION', '/dashboard', ''), '/cumpleanios');
  assert.equal(destinoAlRestaurarSesion('STAFF COMUNICACION', '/alumnos', ''), '/cumpleanios');
  assert.equal(destinoAlRestaurarSesion('STAFF COMUNICACION', '/cumpleanios', ''), null);
  for (const ruta of ['/usuarios', '/Usuarios/', '/%75suarios']) {
    assert.equal(puedeAccederRuta('CAJERO', ruta), false);
    assert.equal(destinoAlRestaurarSesion('CAJERO', ruta, ''), '/');
  }
  const enlace = rutaRevisionDocumento('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'titulacion');
  const busqueda = enlace.slice(enlace.indexOf('?'));
  assert.equal(destinoAlRestaurarSesion('ADMINISTRADOR', '/ficha-alumno', busqueda), null);
  assert.equal(destinoAlRestaurarSesion('COORDINADOR CONTROL ESCOLAR', '/ficha-alumno', busqueda), '/control-escolar');
});

test('construirBreadcrumbRuta ofrece regreso universal y conserva jerarquía por perfil', () => {
  // Administrador
  assert.deepEqual(construirBreadcrumbRuta('/dashboard', 'ADMINISTRADOR'), { pasos: [{ etiqueta: 'Inicio' }] });
  assert.deepEqual(construirBreadcrumbRuta('/alumnos', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Control Escolar', ruta: '/control-escolar' },
      { etiqueta: 'Gestión de alumnos' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/docentes', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Control Académico', ruta: '/control-academico' },
      { etiqueta: 'Docentes' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/deudores', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Control Financiero', ruta: '/' },
      { etiqueta: 'Deudores' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/rh/planes', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Recursos Humanos', ruta: '/rh' },
      { etiqueta: 'Planes de acción NOM-035' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/usuarios', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Configuración' },
      { etiqueta: 'Usuarios' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/control-escolar', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Control Escolar' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/', 'ADMINISTRADOR'), {
    pasos: [
      { etiqueta: 'Inicio', ruta: '/dashboard' },
      { etiqueta: 'Control Financiero' },
    ],
    regresoMovil: { etiqueta: 'Inicio', ruta: '/dashboard' },
  });

  // Coordinaciones
  assert.deepEqual(construirBreadcrumbRuta('/control-escolar', 'COORDINADOR CONTROL ESCOLAR'), {
    pasos: [{ etiqueta: 'Control Escolar' }],
  });
  assert.deepEqual(construirBreadcrumbRuta('/inscripciones', 'COORDINADOR CONTROL ESCOLAR'), {
    pasos: [
      { etiqueta: 'Control Escolar', ruta: '/control-escolar' },
      { etiqueta: 'Inscripciones por ciclo' },
    ],
    regresoMovil: { etiqueta: 'Control Escolar', ruta: '/control-escolar' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/control-academico', 'COORDINADOR ACADEMICO'), {
    pasos: [{ etiqueta: 'Control Académico' }],
  });
  assert.deepEqual(construirBreadcrumbRuta('/horarios', 'COORDINADOR ACADEMICO'), {
    pasos: [
      { etiqueta: 'Control Académico', ruta: '/control-academico' },
      { etiqueta: 'Horarios' },
    ],
    regresoMovil: { etiqueta: 'Control Académico', ruta: '/control-academico' },
  });
  for (const rol of ['COORDINADOR FINANCIERO', 'CAJERO']) {
    assert.deepEqual(construirBreadcrumbRuta('/', rol), { pasos: [{ etiqueta: 'Control Financiero' }] });
    assert.deepEqual(construirBreadcrumbRuta('/control-ingresos/consultar', rol), {
      pasos: [
        { etiqueta: 'Control Financiero', ruta: '/' },
        { etiqueta: 'Control de ingresos' },
      ],
      regresoMovil: { etiqueta: 'Control Financiero', ruta: '/' },
    });
  }
  assert.deepEqual(construirBreadcrumbRuta('/rh', 'COORDINADOR RECURSOS HUMANOS'), {
    pasos: [{ etiqueta: 'Recursos Humanos' }],
  });
  assert.deepEqual(construirBreadcrumbRuta('/rh/evaluacion', 'COORDINADOR RECURSOS HUMANOS'), {
    pasos: [
      { etiqueta: 'Recursos Humanos', ruta: '/rh' },
      { etiqueta: 'Evaluación NOM-035' },
    ],
    regresoMovil: { etiqueta: 'Recursos Humanos', ruta: '/rh' },
  });
  assert.deepEqual(construirBreadcrumbRuta('/estadistica-911', 'COORDINADOR RECURSOS HUMANOS'), {
    pasos: [
      { etiqueta: 'Recursos Humanos', ruta: '/rh' },
      { etiqueta: 'Estadística 911' },
    ],
    regresoMovil: { etiqueta: 'Recursos Humanos', ruta: '/rh' },
  });

  // Docente y Staff Comunicación
  assert.deepEqual(construirBreadcrumbRuta('/calificaciones', 'DOCENTE'), {
    pasos: [{ etiqueta: 'Calificaciones' }],
  });
  assert.deepEqual(construirBreadcrumbRuta('/cumpleanios', 'STAFF COMUNICACION'), {
    pasos: [{ etiqueta: 'Cumpleaños y felicitaciones' }],
  });
});
