import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ProteccionCapturaProvider } from '../src/app/ProteccionCaptura';
import { filtrarRegistrosPorRol } from '../src/cumpleanios/fechas';
import type { PlantillaCumpleanios, RegistroCumpleanios } from '../src/cumpleanios/types';
import TablaTarjetasCumpleanios from '../src/components/cumpleanios/TablaTarjetasCumpleanios';
import '../src/index.css';
import '../src/components/cumpleanios/cumpleanios.css';

const REGISTROS_DEMO: RegistroCumpleanios[] = [
  {
    persona_origen: 'ALUMNO',
    persona_id: '00000000-0000-4000-8000-000000000011',
    referencia_id: '00000000-0000-4000-8000-000000000011',
    anio: 2026,
    nombre_completo: 'Sofía Martínez Hernández',
    subtitulo: 'Licenciatura en Psicología',
    clave: 'CUOM-24011',
    es_doble_funcion: false,
    fecha_nacimiento: '2004-12-22',
    fecha_fuente: 'REGISTRO',
    fecha_celebracion: '2026-12-22',
    mes_celebracion: 12,
    dia_celebracion: 22,
    dias_restantes: 0,
    dias_inhabiles: ['Vacaciones de invierno'],
    telefono: '5511223344',
    whatsapp_telefono: '5511223344',
    email: 'sofia@demo.edu.mx',
    curp: 'MAHS041222MDFRRL01',
    diseno: {
      id: 'd1',
      drive_file_id: 'demoDrive1',
      drive_url_archivo: 'https://drive.google.com/file/d/demoDrive1/view',
      drive_enlace_publico: 'https://drive.google.com/file/d/demoDrive1/view',
      enlace_publico_activo: true,
      storage_path: null,
      mime_type: 'image/png',
      nombre_archivo: 'sofia-2026.png',
      origen_diseno: 'SUBIDA_DIRECTA',
      entregado_anual: true,
      entregado_en: '2026-12-20T15:00:00Z',
      notas: null,
    },
    entregado_anual: true,
    envio: {
      estado: 'PENDIENTE',
      fecha_programada: null,
      enviado_en: null,
      origen_confirmacion: null,
      actor_telegram: null,
      mensaje_final: null,
      notas: null,
    },
    no_felicitar: false,
    motivo_no_felicitar: null,
  },
  {
    persona_origen: 'DOCENTE',
    persona_id: '00000000-0000-4000-8000-000000000012',
    referencia_id: '00000000-0000-4000-8000-000000000012',
    anio: 2026,
    nombre_completo: 'Dr. Héctor Ramírez Ortega',
    subtitulo: 'Docente · Coordinador de Área',
    clave: 'DOC-012',
    es_doble_funcion: true,
    fecha_nacimiento: '1982-12-25',
    fecha_fuente: 'CURP',
    fecha_celebracion: '2026-12-25',
    mes_celebracion: 12,
    dia_celebracion: 25,
    dias_restantes: 3,
    dias_inhabiles: ['Navidad'],
    telefono: '5544332211',
    whatsapp_telefono: '5544332211',
    email: 'hector@demo.edu.mx',
    curp: 'RAOH821225HDFRRL02',
    diseno: null,
    entregado_anual: false,
    envio: {
      estado: 'ENVIADO',
      fecha_programada: null,
      enviado_en: '2026-12-22T14:15:00Z',
      origen_confirmacion: 'TELEGRAM',
      actor_telegram: 'Laura Admin',
      mensaje_final: null,
      notas: null,
    },
    no_felicitar: false,
    motivo_no_felicitar: null,
  },
  {
    persona_origen: 'ADMINISTRATIVO',
    persona_id: '00000000-0000-4000-8000-000000000013',
    referencia_id: '00000000-0000-4000-8000-000000000013',
    anio: 2026,
    nombre_completo: 'Elena Vargas Soto',
    subtitulo: 'Control de Gestión',
    clave: 'RH',
    es_doble_funcion: false,
    fecha_nacimiento: '1991-12-29',
    fecha_fuente: 'REGISTRO',
    fecha_celebracion: '2026-12-29',
    mes_celebracion: 12,
    dia_celebracion: 29,
    dias_restantes: 7,
    dias_inhabiles: [],
    telefono: '5599887766',
    whatsapp_telefono: '5599887766',
    email: 'elena@demo.edu.mx',
    curp: 'VASE911229MDFRRL03',
    diseno: null,
    entregado_anual: false,
    envio: {
      estado: 'PROGRAMADO',
      fecha_programada: '2026-12-29',
      enviado_en: null,
      origen_confirmacion: null,
      actor_telegram: null,
      mensaje_final: null,
      notas: null,
    },
    no_felicitar: false,
    motivo_no_felicitar: null,
  },
];

const PLANTILLAS_DEMO: PlantillaCumpleanios[] = [
  {
    id: 'p1',
    perfil: 'ALUMNO',
    nombre: 'Felicitación alumno',
    cuerpo_whatsapp: '¡Feliz cumpleaños, {nombre}!',
    cuerpo_telegram: 'Hoy cumple años {nombre}.',
    nota_diseno: 'Usar identidad institucional.',
    activa: true,
    predeterminada: true,
  },
];

function Ensayo() {
  const [rol, setRol] = useState('ADMINISTRADOR');
  const [oscuro, setOscuro] = useState(false);
  const [ultimoEvento, setUltimoEvento] = useState('');
  const visibles = filtrarRegistrosPorRol(REGISTROS_DEMO, rol);
  const esComunicacion = rol === 'STAFF COMUNICACION';

  const alternarTema = () => {
    const sig = !oscuro;
    setOscuro(sig);
    document.documentElement.classList.toggle('dark', sig);
  };

  return (
    <ProteccionCapturaProvider>
      <Toaster />
      <main className="cumple-contenedor">
        <div className="cumple-panel mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold">Ensayo visual aislado · Cumpleaños y felicitaciones</h1>
            <p className="text-xs text-[var(--ui-texto-secundario)]">Sin llamadas reales a Supabase, Google Drive ni Telegram ({PLANTILLAS_DEMO.length} plantilla ficticia).</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Perfil de ensayo"
              value={rol}
              onChange={e => setRol(e.target.value)}
              className="cumple-control !w-auto"
            >
              <option value="ADMINISTRADOR">ADMINISTRADOR</option>
              <option value="COORDINADOR RECURSOS HUMANOS">COORDINADOR RECURSOS HUMANOS</option>
              <option value="COORDINADOR CONTROL ESCOLAR">COORDINADOR CONTROL ESCOLAR</option>
              <option value="COORDINADOR ACADEMICO">COORDINADOR ACADEMICO</option>
              <option value="STAFF COMUNICACION">STAFF COMUNICACION</option>
            </select>
            <button type="button" onClick={alternarTema} className="ui-boton ui-boton-secundario">
              {oscuro ? 'Tema claro' : 'Tema oscuro'}
            </button>
          </div>
        </div>

        {ultimoEvento && (
          <p className="mb-3 text-xs text-[var(--ui-texto-secundario)]">Última acción de prueba: {ultimoEvento}</p>
        )}

        <TablaTarjetasCumpleanios
          registros={visibles}
          esComunicacion={esComunicacion}
          puedeEditarDiseno={rol === 'ADMINISTRADOR' || esComunicacion}
          onAbrirDiseno={r => setUltimoEvento(`Diseño de ${r.nombre_completo}`)}
          onAbrirEnvio={r => setUltimoEvento(`WhatsApp para ${r.nombre_completo}`)}
        />
      </main>
    </ProteccionCapturaProvider>
  );
}

const router = createMemoryRouter([{ path: '*', element: <Ensayo /> }]);
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
