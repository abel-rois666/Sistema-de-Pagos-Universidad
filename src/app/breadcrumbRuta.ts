import { normalizarRuta } from './capacidades';
import { rutaInicialUsuario } from './inicioUsuario';
import { menuActivo, menuAplicacion } from './menuAplicacion';
import { tituloRuta } from './titulosRutas';

export interface PasoBreadcrumb {
  etiqueta: string;
  ruta?: string;
}

export interface BreadcrumbNavegacion {
  pasos: PasoBreadcrumb[];
  regresoMovil?: { etiqueta: string; ruta: string };
}

const ETIQUETAS_INICIO: Record<string, string> = {
  '/dashboard': 'Inicio',
  '/control-escolar': 'Control Escolar',
  '/control-academico': 'Control Académico',
  '/rh': 'Recursos Humanos',
  '/cumpleanios': 'Cumpleaños y felicitaciones',
  '/': 'Control Financiero',
};

/** Construye la ruta jerárquica de navegación según el menú autorizado del perfil. */
export function construirBreadcrumbRuta(ruta: string, rol?: string | null): BreadcrumbNavegacion {
  const path = normalizarRuta(ruta.split('?')[0]);
  const tituloActual = tituloRuta(ruta, rol);

  if (!rol || rol === 'DOCENTE' || rol === 'STAFF COMUNICACION') {
    return { pasos: [{ etiqueta: tituloActual }] };
  }

  const inicio = rutaInicialUsuario(rol);
  if (path === inicio) {
    return { pasos: [{ etiqueta: tituloActual }] };
  }

  const etiquetaInicio = ETIQUETAS_INICIO[inicio] || 'Inicio';
  const seccion = menuActivo(menuAplicacion(rol), path);
  const pasos: PasoBreadcrumb[] = [{ etiqueta: etiquetaInicio, ruta: inicio }];

  if (seccion && seccion.path !== inicio) {
    if (seccion.path === '#') {
      pasos.push({ etiqueta: seccion.name });
    } else if (seccion.path !== path) {
      pasos.push({ etiqueta: seccion.name, ruta: seccion.path });
    }
  }

  pasos.push({ etiqueta: tituloActual });

  return {
    pasos,
    regresoMovil: { etiqueta: etiquetaInicio, ruta: inicio },
  };
}
