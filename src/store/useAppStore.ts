import { create } from 'zustand';

import { AuthSlice, createAuthSlice } from './slices/createAuthSlice';
import { UISlice, createUISlice } from './slices/createUISlice';
import { AcademicosSlice, createAcademicosSlice } from './slices/createAcademicosSlice';
import { AlumnosSlice, createAlumnosSlice } from './slices/createAlumnosSlice';
import { PagosSlice, createPagosSlice } from './slices/createPagosSlice';
import { CatalogosSlice, createCatalogosSlice } from './slices/createCatalogosSlice';

import { academicosService } from '../services/academicosService';
import { alumnosService } from '../services/alumnosService';
import { pagosService } from '../services/pagosService';
import { catalogosService } from '../services/catalogosService';
import { configService } from '../services/configService';
import { combinarPerfilExtendidoAlumnos } from '../alumnos/proyeccionesAlumno';

export interface OpcionesRefreshPago {
  alumnoId?: string | null;
  planId?: string | null;
  actualizarSaldo?: boolean;
  actualizarPlanesAlumno?: boolean;
}

type AppState = AuthSlice & 
  UISlice & 
  AcademicosSlice & 
  AlumnosSlice & 
  PagosSlice & 
  CatalogosSlice & {
    alumnosDetalleCargadoIds: Record<string, true>;
    alumnosPerfilListadoCargado: boolean;
    fetchAllData: () => Promise<void>;
    fetchCarreras: () => Promise<void>;
    refreshPlans: () => Promise<void>;
    refreshPlanById: (planId: string) => Promise<void>;
    refreshPlanesByAlumno: (alumnoId: string) => Promise<void>;
    refreshAlumnos: () => Promise<void>;
    refreshAlumnoById: (alumnoId: string) => Promise<void>;
    ensureAlumnoDetalle: (alumnoId: string) => Promise<void>;
    ensureAlumnosPerfilListado: () => Promise<void>;
    refreshAfterPayment: (opciones?: OpcionesRefreshPago) => Promise<void>;
  };

let ultimaConsultaPlanes = 0;
const promesasDetalleAlumno = new Map<string, Promise<void>>();
let promesaPerfilListado: Promise<void> | null = null;

export const useAppStore = create<AppState>()((...a) => ({
  ...createAuthSlice(...a),
  ...createUISlice(...a),
  ...createAcademicosSlice(...a),
  ...createAlumnosSlice(...a),
  ...createPagosSlice(...a),
  ...createCatalogosSlice(...a),
  alumnosDetalleCargadoIds: {},
  alumnosPerfilListadoCargado: false,

  fetchCarreras: async () => {
    if (a[1]().currentUser?.rol === 'STAFF COMUNICACION') return;
    const res = await academicosService.getCarreras();
    if (res.success) {
      a[0]({ carreras: res.data });
    } else {
      console.error("Error fetching carreras:", res.error);
    }
  },

  fetchAllData: async () => {
    const set = a[0];
    const get = a[1];
    set({ loading: true });

    // STAFF COMUNICACION está aislado por RLS de todas las tablas operativas ajenas.
    if (get().currentUser?.rol === 'STAFF COMUNICACION') {
      try {
        const configRes = await configService.getAppConfig();
        if (configRes.success) set({ appConfig: configRes.data });
      } catch (err) {
        console.log('Error al cargar configuración base:', err);
      } finally {
        set({ loading: false, authChecked: true });
      }
      return;
    }

    try {
      const [
        planesRes,
        ciclosRes,
        alumnosRes,
        catalogosRes,
        plantillasRes,
        configRes
      ] = await Promise.all([
        pagosService.getPlanesPago(),
        academicosService.getCiclosEscolares(),
        alumnosService.getAlumnos(),
        catalogosService.getCatalogos(),
        pagosService.getPlantillasPlan(),
        configService.getAppConfig()
      ]);

      await get().fetchCarreras();

      const newState: Partial<AppState> = {};

      if (configRes.success) newState.appConfig = configRes.data;
      if (planesRes.success) newState.plans = planesRes.data;
      if (alumnosRes.success) {
        newState.alumnos = alumnosRes.data;
        newState.alumnosDetalleCargadoIds = {};
        newState.alumnosPerfilListadoCargado = false;
      }
      if (plantillasRes.success) newState.plantillas = plantillasRes.data;
      
      if (catalogosRes.success) {
        // Aprovechar el setCatalogoItems del slice para que actualice la derivación 'catalogos'
        get().setCatalogoItems(catalogosRes.data);
      }

      if (ciclosRes.success && ciclosRes.data.length > 0) {
        newState.ciclos = ciclosRes.data;
        
        const currentActive = get().activeCicloId;
        const userCycle = get().currentUser?.ultimo_ciclo_id;
        const savedId = localStorage.getItem('current_ciclo_id');
        
        let targetId = currentActive || userCycle || savedId;
        
        if (targetId && ciclosRes.data.some(c => c.id === targetId)) {
          newState.activeCicloId = targetId;
        } else {
          const activeDb = ciclosRes.data.find(c => c.activo);
          if (activeDb) newState.activeCicloId = activeDb.id;
        }
      }

      set(newState);
    } catch (err) {
      console.log('Error al cargar datos globales en Zustand:', err);
    } finally {
      set({ loading: false, authChecked: true });
    }
  },

  refreshPlans: async () => {
    const consulta = ++ultimaConsultaPlanes;
    const res = await pagosService.getPlanesPago();
    if (res.success && consulta === ultimaConsultaPlanes) a[0]({ plans: res.data });
  },

  refreshPlanById: async (planId: string) => {
    if (!planId) return;
    const res = await pagosService.getPlanPagoById(planId);
    if (!res.success) throw res.error;
    const plan = res.data;
    a[1]().setPlans(prev =>
      plan
        ? prev.some(p => p.id === planId)
          ? prev.map(p => (p.id === planId ? plan : p))
          : [...prev, plan]
        : prev.filter(p => p.id !== planId)
    );
  },

  refreshPlanesByAlumno: async (alumnoId: string) => {
    if (!alumnoId) return;
    const res = await pagosService.getPlanesPagoByAlumno(alumnoId);
    if (!res.success) throw res.error;
    const planesAlumno = res.data;
    a[1]().setPlans(prev => [
      ...prev.filter(p => p.alumno_id !== alumnoId),
      ...planesAlumno,
    ]);
  },

  refreshAlumnos: async () => {
    const res = await alumnosService.getAlumnos();
    if (res.success) {
      a[0]({
        alumnos: res.data,
        alumnosDetalleCargadoIds: {},
        alumnosPerfilListadoCargado: false,
      });
    }
  },

  refreshAlumnoById: async (alumnoId: string) => {
    if (!alumnoId) return;
    const res = await alumnosService.getAlumnoById(alumnoId);
    if (!res.success) throw res.error;
    const alumno = res.data;
    a[1]().setAlumnos(prev =>
      prev.some(item => item.id === alumnoId)
        ? prev.map(item => (item.id === alumnoId ? alumno : item))
        : [...prev, alumno]
    );
    a[0](state => ({
      alumnosDetalleCargadoIds: { ...state.alumnosDetalleCargadoIds, [alumnoId]: true },
    }));
    // Sincronizar nombre visible en planes locales sin re-consultar vista_planes_pago
    if (alumno.nombre_completo) {
      a[1]().setPlans(prev =>
        prev.some(p => p.alumno_id === alumnoId && p.nombre_alumno !== alumno.nombre_completo)
          ? prev.map(p => (p.alumno_id === alumnoId ? { ...p, nombre_alumno: alumno.nombre_completo } : p))
          : prev
      );
    }
  },

  ensureAlumnoDetalle: async (alumnoId: string) => {
    if (!alumnoId) return;
    if (a[1]().alumnosDetalleCargadoIds[alumnoId]) return;
    const enVuelo = promesasDetalleAlumno.get(alumnoId);
    if (enVuelo) return enVuelo;
    const tarea = a[1]().refreshAlumnoById(alumnoId).finally(() => {
      if (promesasDetalleAlumno.get(alumnoId) === tarea) {
        promesasDetalleAlumno.delete(alumnoId);
      }
    });
    promesasDetalleAlumno.set(alumnoId, tarea);
    return tarea;
  },

  ensureAlumnosPerfilListado: async () => {
    if (a[1]().alumnosPerfilListadoCargado) return;
    if (promesaPerfilListado) return promesaPerfilListado;
    const tarea = alumnosService.getPerfilesExtendidosListado().then(res => {
      if (!res.success) throw res.error;
      a[1]().setAlumnos(prev => combinarPerfilExtendidoAlumnos(prev, res.data));
      a[0]({ alumnosPerfilListadoCargado: true });
    }).finally(() => {
      if (promesaPerfilListado === tarea) {
        promesaPerfilListado = null;
      }
    });
    promesaPerfilListado = tarea;
    return tarea;
  },

  refreshAfterPayment: async (opciones?: OpcionesRefreshPago) => {
    if (!opciones) {
      await Promise.all([a[1]().refreshPlans(), a[1]().refreshAlumnos()]);
      return;
    }

    const tareas: Promise<unknown>[] = [];
    if (opciones.planId) {
      tareas.push(a[1]().refreshPlanById(opciones.planId));
    } else if (opciones.actualizarPlanesAlumno && opciones.alumnoId) {
      tareas.push(a[1]().refreshPlanesByAlumno(opciones.alumnoId));
    }

    if (opciones.actualizarSaldo && opciones.alumnoId) {
      tareas.push(
        alumnosService.getSaldoAlumnoById(opciones.alumnoId).then(res => {
          if (!res.success) throw res.error;
          a[1]().setAlumnos(prev =>
            prev.map(item =>
              item.id === opciones.alumnoId
                ? { ...item, saldo_a_favor: res.data.saldo_a_favor ?? 0 }
                : item
            )
          );
        })
      );
    }

    if (tareas.length > 0) {
      await Promise.all(tareas);
    }
  }
}));
