import React, { useState, useEffect, useCallback, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { isMatch } from 'date-fns';
import ResumenProgramaAlumno from '../ficha/ResumenProgramaAlumno';
import MediosConocimientoEscuela from '../alumnos/MediosConocimientoEscuela';
import toast from 'react-hot-toast';
import {
  MapPin, IdCard, Phone, Save, Edit2,
  Loader2, X, CheckCircle, AlertCircle, Baby,
  School, HeartHandshake, Search, ShieldCheck, ShieldX, Wand2, GraduationCap,
  Check, History, Sparkles, Lock
} from 'lucide-react';
import type { Alumno, AlumnoPrograma } from '../../types';
import { supabase } from '../../lib/supabase';
import { academicosService } from '../../services/academicosService';
import { useAppStore } from '../../store/useAppStore';
import { lookupCP, getStateAbbr, STATE_MAPPING, ESTADOS_LIST, mapToLegacyCode } from '../../utils/geoUtils';
import { calcularCURP, calcularDigitoVerificador, inferirDigito17 } from '../../utils/curpUtils';
import { esSeleccionMediosValida, type MedioConocimientoEscuela } from '../../utils/medioConocimientoEscuela';
import { formatGrado, normalizeGrado, opcionCatalogoGrado } from '../../utils/formatUtils';
import ModalConfirmacion, { ModalConfirmacionProps } from '../ui/ModalConfirmacion';

// ── Utilidades ──────────────────────────────────────────────────────────────

/** Calcula edad en años completos a partir de una fecha ISO YYYY-MM-DD */
function calcularEdad(fechaNacimiento: string | null | undefined): number | null {
  if (!fechaNacimiento) return null;
  const hoy = new Date();
  const nac = new Date(fechaNacimiento + 'T00:00:00'); // forzar hora local
  if (isNaN(nac.getTime())) return null;
  let edad = hoy.getFullYear() - nac.getFullYear();
  const mesActual = hoy.getMonth();
  const mesNac = nac.getMonth();
  if (mesActual < mesNac || (mesActual === mesNac && hoy.getDate() < nac.getDate())) {
    edad--;
  }
  return edad >= 0 ? edad : null;
}

/** Formatea fecha YYYY-MM-DD → DD/MM/YYYY para mostrar */
function formatFecha(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}


// ── Tipos locales ────────────────────────────────────────────────────────────

/** Estado interno del formulario (sexo como string para admitir vacío) */
interface FormData {
  matricula: string;
  domicilio: string;
  cp: string;
  municipio: string;
  /**
   * En el formulario se guarda el NOMBRE COMPLETO del estado (ej. 'Ciudad de México').
   * Al persistir en Supabase se convierte a la abreviatura GES 4 (ej. 'DF').
   * Al cargar desde la BD se convierte la abreviatura de vuelta al nombre largo.
   */
  estado: string;
  curp: string;
  fecha_nacimiento: string;
  estado_nacimiento: string;
  nacionalidad: string;
  escuela_procedencia: string;
  estado_escolaridad: string;
  fecha_terminacion_procedencia: string;
  telefono: string;
  celular: string;
  email: string;
  /** 'H' | 'M' | '' (vacío = sin seleccionar) */
  sexo: string;
  discapacidad: string;
  lengua_indigena: string;
  medio_conocimiento_escuela: MedioConocimientoEscuela[];
}
type CampoTextoDatosGenerales = Exclude<keyof FormData, 'medio_conocimiento_escuela'>;

// Mapa inverso: abreviatura GES 4 → nombre largo (primer match)
const ABBR_TO_NAME: Record<string, string> = Object.entries(STATE_MAPPING)
  .reduce<Record<string, string>>((acc, [nombre, abrev]) => {
    if (!acc[abrev]) acc[abrev] = nombre; // conservar el primer nombre canónico
    return acc;
  }, {});


interface Props {
  key?:string;
  alumno: Alumno;
  isAdmin: boolean;
  onAlumnoUpdated: () => void;
  onVerTrayectoria?: (programaId:string) => void;
  onCapturaChange?: (abierta:boolean) => void;
}

// ── Sub-componentes ──────────────────────────────────────────────────────────

interface SectionProps {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}
function Section({ icon, title, children }: SectionProps) {
  return (
    <div className="mb-6 last:mb-0">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[#1456f0] dark:text-[#60a5fa]">{icon}</span>
        <h3
          className="text-sm font-semibold [color:var(--ui-texto)]"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          {title}
        </h3>
        <div className="flex-1 h-px bg-[#e5e7eb] dark:bg-[rgba(255,255,255,0.08)]" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {children}
      </div>
    </div>
  );
}

interface FieldProps {
  label: string;
  value: string | null | undefined;
  editing: boolean;
  name: CampoTextoDatosGenerales;
  onChange: (name: CampoTextoDatosGenerales, value: string) => void;
  type?: 'text' | 'date' | 'email' | 'tel';
  placeholder?: string;
  maxLength?: number;
  readonlyDisplay?: string; // override display text in read-only
  className?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Cuando el campo ocupa 2 o 3 columnas en el grid padre */
  colSpan?: 2 | 3;
}
function Field({
  label, value, editing, name, onChange,
  type = 'text', placeholder, maxLength, readonlyDisplay, inputRef, colSpan, className,
}: FieldProps) {
  const id = useId();
  const spanClass = colSpan === 3 ? 'sm:col-span-2 xl:col-span-3' : colSpan === 2 ? 'sm:col-span-2' : '';
  const displayValue = readonlyDisplay ?? (type === 'date' && value ? formatFecha(value) : value);

  return (
    <div className={className ?? spanClass}>
      <label
        htmlFor={editing ? id : undefined}
        className="block text-sm font-semibold ui-texto-secundario mb-1"
        style={{ fontFamily: 'var(--font-ui)' }}
      >
        {label}
      </label>
      {editing ? (
        <input
          id={id}
          ref={inputRef}
          type={type}
          value={value ?? ''}
          onChange={e => onChange(name, e.target.value)}
          placeholder={placeholder ?? label}
          maxLength={maxLength}
          className="ui-campo w-full"
          style={{ fontFamily: 'var(--font-ui)' }}
        />
      ) : (
        <p
          className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px] break-words"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          {displayValue || <span className="ui-texto-tenue italic">Sin dato</span>}
        </p>
      )}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string | null | undefined;
  editing: boolean;
  name: CampoTextoDatosGenerales;
  onChange: (name: CampoTextoDatosGenerales, value: string) => void;
  options: readonly { value: string; label: string }[];
  colSpan?: 2 | 3;
}
function SelectField({ label, value, editing, name, onChange, options, colSpan }: SelectFieldProps) {
  const id = useId();
  const spanClass = colSpan === 3 ? 'sm:col-span-2 xl:col-span-3' : colSpan === 2 ? 'sm:col-span-2' : '';
  const selected = options.find(o => o.value === value);

  return (
    <div className={spanClass}>
      <label
        htmlFor={editing ? id : undefined}
        className="block text-sm font-semibold ui-texto-secundario mb-1"
        style={{ fontFamily: 'var(--font-ui)' }}
      >
        {label}
      </label>
      {editing ? (
        <select
          id={id}
          value={value ?? ''}
          onChange={e => onChange(name, e.target.value)}
          className="ui-campo w-full"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          <option value="">— Seleccionar —</option>
          {options.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      ) : (
        <p
          className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          {selected?.label ?? (value || <span className="ui-texto-tenue italic">Sin dato</span>)}
        </p>
      )}
    </div>
  );
}

// ── StateSelector: combobox con búsqueda para estados de la república ────────

interface StateSelectorProps {
  label: string;
  value: string;
  editing: boolean;
  onChange: (nombre: string) => void;
  colSpan?: 2 | 3;
}
function StateSelector({ label, value, editing, onChange, colSpan }: StateSelectorProps) {
  const spanClass = colSpan === 3 ? 'sm:col-span-2 xl:col-span-3' : colSpan === 2 ? 'sm:col-span-2' : '';
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef  = useRef<HTMLUListElement>(null);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0, width: 0 });

  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const filtered = query.length === 0
    ? ESTADOS_LIST
    : ESTADOS_LIST.filter(e => norm(e.nombre).includes(norm(query)) || norm(e.abbr).includes(norm(query)));

  const displayName = ESTADOS_LIST.find(e => e.abbr === value?.toUpperCase())?.nombre ?? value;

  // Recalcular posición cada vez que se abre
  const openDropdown = () => {
    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      setDropPos({ top: r.bottom + 4, left: r.left, width: r.width });
    }
    setQuery('');
    setOpen(true);
  };

  // Cerrar al hacer clic fuera (tanto del input como de la lista portal)
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        inputRef.current && !inputRef.current.contains(target) &&
        listRef.current  && !listRef.current.contains(target)
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const handleSelect = (nombre: string) => {
    onChange(nombre);
    setOpen(false);
    setQuery('');
  };

  return (
    <div className={spanClass}>
      <label
        className="block text-sm font-semibold ui-texto-secundario mb-1"
        style={{ fontFamily: 'var(--font-ui)' }}
      >
        {label}
        {editing && getStateAbbr(value) && (
          <span className="ml-2 text-[10px] font-bold text-[#1456f0]/60 dark:text-[#60a5fa]/60 uppercase tracking-wider">
            → GES4: {getStateAbbr(value)}
          </span>
        )}
      </label>

      {editing ? (
        <div className="relative">
          <input
            ref={inputRef}
            type="text"
            value={open ? query : (displayName || '')}
            placeholder="Buscar estado…"
            autoComplete="off"
            onFocus={openDropdown}
            onChange={e => { setQuery(e.target.value); if (!open) openDropdown(); }}
            className="ui-campo w-full pr-8"
            style={{ fontFamily: 'var(--font-ui)' }}
          />
          <span className="absolute inset-y-0 right-2 flex items-center pointer-events-none text-[#8e8e93]">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9" /></svg>
          </span>

          {open && createPortal(
            <ul
              ref={listRef}
              style={{
                position: 'fixed',
                top:   dropPos.top,
                left:  dropPos.left,
                width: dropPos.width,
                zIndex: 9999,
              }}
              className="max-h-52 overflow-y-auto [background:var(--ui-superficie)] border [border-color:var(--ui-borde)] rounded-[10px] shadow-[0_8px_32px_rgba(0,0,0,0.18)] py-1"
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-2 text-xs text-[#8e8e93] italic" style={{ fontFamily: 'var(--font-ui)' }}>Sin resultados</li>
              ) : filtered.map(e => (
                <li
                  key={e.abbr}
                  onMouseDown={() => handleSelect(e.nombre)}
                  className={`flex items-center justify-between px-3 py-2 cursor-pointer text-sm transition-colors ${
                    (value === e.nombre || value === e.abbr)
                      ? 'bg-[#1456f0]/10 dark:bg-[#3b82f6]/20 text-[#1456f0] dark:text-[#60a5fa] font-semibold'
                      : 'text-[#222222] dark:text-gray-200 hover:bg-[#f0f4ff] dark:hover:bg-[rgba(255,255,255,0.06)]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                >
                  <span>{e.nombre}</span>
                  <span className="text-[10px] font-bold text-[#8e8e93] dark:text-[#6b7280] ml-2">{e.abbr}</span>
                </li>
              ))}
            </ul>,
            document.body
          )}
        </div>
      ) : (
        <p
          className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]"
          style={{ fontFamily: 'var(--font-ui)' }}
        >
          {displayName || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
        </p>
      )}
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────

export default function TabDatosGenerales({ alumno, isAdmin, onAlumnoUpdated, onVerTrayectoria, onCapturaChange }: Props) {
  const buildForm = useCallback((a: Alumno): FormData => ({
    matricula: a.matricula ?? '',
    domicilio: a.domicilio ?? '',
    cp: a.cp ?? '',
    municipio: a.municipio ?? '',
    estado: a.estado ?? '',
    curp: a.curp ?? '',
    fecha_nacimiento: a.fecha_nacimiento ?? '',
    estado_nacimiento: a.estado_nacimiento ?? '',
    nacionalidad: a.nacionalidad ?? 'MEXICANA',
    escuela_procedencia: a.escuela_procedencia ?? '',
    estado_escolaridad: a.estado_escolaridad ?? '',
    fecha_terminacion_procedencia: a.fecha_terminacion_procedencia ?? '',
    telefono: a.telefono ?? '',
    celular: a.celular ?? '',
    email: a.email ?? '',
    sexo: a.sexo ?? '',
    discapacidad: a.discapacidad ?? '',
    lengua_indigena: a.lengua_indigena ?? '',
    medio_conocimiento_escuela: typeof a.medio_conocimiento_escuela === 'string'
      ? [a.medio_conocimiento_escuela]
      : a.medio_conocimiento_escuela ?? [],
  }), []);

  const [isValidatingCURP, setIsValidatingCURP] = useState(false);

  const { carreras, currentUser, catalogos, alumnosDetalleCargadoIds, ensureAlumnoDetalle } = useAppStore();
  const hideSensibleData = currentUser?.rol === 'COORDINADOR FINANCIERO';
  const detalleAlumnoCargado = Boolean(alumnosDetalleCargadoIds[alumno.id]);
  const [cargandoDetalle, setCargandoDetalle] = useState(!detalleAlumnoCargado);
  const [errorDetalle, setErrorDetalle] = useState('');
  const [reintentoDetalle, setReintentoDetalle] = useState(0);

  useEffect(() => {
    let vigente = true;
    if (detalleAlumnoCargado) {
      setCargandoDetalle(false);
      setErrorDetalle('');
      return;
    }
    setCargandoDetalle(true);
    setErrorDetalle('');
    void ensureAlumnoDetalle(alumno.id)
      .then(() => {
        if (vigente) setCargandoDetalle(false);
      })
      .catch(() => {
        if (vigente) {
          setCargandoDetalle(false);
          setErrorDetalle('No se pudieron cargar los datos personales completos del alumno. Reintenta antes de editar.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [alumno.id, detalleAlumnoCargado, ensureAlumnoDetalle, reintentoDetalle]);

  const [form, setForm] = useState<FormData>(buildForm(alumno));
  const fechaTerminacionOriginal = useRef(form.fecha_terminacion_procedencia);
  const medioConocimientoOriginal = useRef(form.medio_conocimiento_escuela);
  const gradoOriginal = useRef(alumno.grado_actual ?? '');
  const gradoId = useId();
  const fechaTerminacionInput = useRef<HTMLInputElement>(null);
  const [academicForm, setAcademicForm] = useState({
    apellido_paterno: alumno.apellido_paterno || '',
    apellido_materno: alumno.apellido_materno || '',
    nombres: alumno.nombres || '',
    grado_actual: alumno.grado_actual ?? '',
    turno: alumno.turno || 'MIXTO',
    estatus: alumno.estatus || 'ACTIVO',
    beca_tipo: alumno.beca_tipo || 'NINGUNA',
    beca_porcentaje: alumno.beca_porcentaje || '0%',
    observaciones_pago_titulacion: alumno.observaciones_pago_titulacion || ''
  });

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [curpStatus, setCurpStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const [systemConfirmModal, setSystemConfirmModal] = useState<ModalConfirmacionProps>({ isOpen: false, title: '', message: '', onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })) });
  
  const toTitleCase = (str: string) => {
    if (!str) return '';
    return str.toLowerCase().replace(/(?:^|\s|-)\S/g, match => match.toUpperCase());
  };

  const [contactErrors, setContactErrors] = useState<{ telefono?: string; celular?: string; email?: string }>({});
  const [cpLoading, setCpLoading] = useState(false);
  const [cpError, setCpError] = useState<string | null>(null);
  const cpAbortRef = useRef<AbortController | null>(null);

  const [terminoBusqueda, setTerminoBusqueda] = useState(alumno.nombre_completo || '');
  const [resultadosGes, setResultadosGes] = useState<any[]>([]);
  const [buscandoGes, setBuscandoGes] = useState(false);

  const [programas,setProgramas]=useState<AlumnoPrograma[]>([]);
  const [loadingProgramas,setLoadingProgramas]=useState(true);
  const [errorProgramas,setErrorProgramas]=useState(false);
  useEffect(()=>{let vigente=true;setLoadingProgramas(true);setErrorProgramas(false);
    academicosService.getProgramasAlumno(alumno.id).then(r=>{if(!vigente)return;if(r.success)setProgramas(r.data||[]);else{setProgramas([]);setErrorProgramas(true);}}).catch(()=>{if(vigente){setProgramas([]);setErrorProgramas(true);}}).finally(()=>{if(vigente)setLoadingProgramas(false);});
    return()=>{vigente=false;};
  },[alumno.id]);
  useEffect(()=>{onCapturaChange?.(editing);return()=>onCapturaChange?.(false);},[editing,onCapturaChange]);

  const handleBuscarGES = async () => {
    if (!terminoBusqueda.trim()) return;
    setBuscandoGes(true);
    setResultadosGes([]);
    try {
      const baseUrl = (import.meta.env.VITE_GES_API_URL || 'http://localhost:3001').trim().replace(/\/$/, '');
      const res = await fetch(`${baseUrl}/api/legacy/alumnos/buscar?q=${encodeURIComponent(terminoBusqueda.trim())}`);
      if (!res.ok) throw new Error('Error al buscar en GES 4');
      const data = await res.json();
      if (data.length === 0) {
        toast('No se encontraron coincidencias en GES 4.', { icon: 'ℹ️' });
      }
      setResultadosGes(data);
    } catch (err: any) {
      toast.error(err.message || 'Error de conexión con el sistema legado');
    } finally {
      setBuscandoGes(false);
    }
  };

  const handleSeleccionarAlumno = (datosGes: any) => {
    const msg = alumno.sincronizado_el 
      ? `¡Atención! Este registro ya fue sincronizado el ${new Date(alumno.sincronizado_el).toLocaleDateString()}. ¿Estás seguro de que quieres volver a sobrescribir los datos actuales?`
      : "¿Estás seguro de que deseas sobrescribir los datos actuales con la información del sistema legado? Los datos vacíos se reemplazarán.";
    
    setSystemConfirmModal({
      isOpen: true,
      title: 'Sincronizar Alumno',
      message: msg,
      type: 'warning',
      onCancel: () => setSystemConfirmModal(prev => ({ ...prev, isOpen: false })),
      onConfirm: () => {
        setSystemConfirmModal(prev => ({ ...prev, isOpen: false }));
        const expand = (v: string) => ESTADOS_LIST.find(e => e.abbr === v?.toUpperCase())?.nombre ?? v;

        // La fecha de terminación y el medio de conocimiento se conservan al traer datos de GES.
        setForm(prev => ({
          ...prev,
          matricula: datosGes.matricula || '',
          curp: datosGes.curp || '',
          fecha_nacimiento: datosGes.fecha_nacimiento || '',
          sexo: datosGes.sexo || '',
          domicilio: datosGes.domicilio || '',
          cp: datosGes.cp || '',
          telefono: datosGes.telefono || '',
          celular: datosGes.celular || '',
          email: datosGes.email || '',
          estado_nacimiento: expand(mapToLegacyCode(datosGes.estado_nacimiento ? String(datosGes.estado_nacimiento).trim() : '')),
          nacionalidad: datosGes.nacionalidad || 'MEXICANA',
          escuela_procedencia: datosGes.escuela_procedencia || '',
          estado_escolaridad: expand(mapToLegacyCode(datosGes.estado_escolaridad ? String(datosGes.estado_escolaridad).trim() : '')),
          discapacidad: datosGes.discapacidad || 'NINGUNA',
          lengua_indigena: datosGes.lengua_indigena || 'NINGUNA',
        }));

        if (datosGes.cp) {
          handleZipCodeChange(datosGes.cp);
        }

        setResultadosGes([]);
        toast.success('Datos mapeados en el formulario. Recuerda "Guardar Cambios".');
      }
    });
  };

  // buildForm necesita convertir abreviatura → nombre largo al cargar
  const buildFormWithConversion = useCallback((a: Alumno): FormData => {
    const raw = buildForm(a);
    // Expandir abreviaturas a nombre largo para los 3 campos de estado
    const expand = (v: string) => ESTADOS_LIST.find(e => e.abbr === v?.toUpperCase())?.nombre ?? v;
    if (raw.estado)             raw.estado             = expand(raw.estado);
    if (raw.estado_nacimiento)  raw.estado_nacimiento  = expand(raw.estado_nacimiento);
    if (raw.estado_escolaridad) raw.estado_escolaridad = expand(raw.estado_escolaridad);
    return raw;
  }, [buildForm]);

  // Sincronizar cuando cambia el alumno seleccionado
  useEffect(() => {
    if (!editing) {
      const datos = buildFormWithConversion(alumno);
      fechaTerminacionOriginal.current = datos.fecha_terminacion_procedencia;
      medioConocimientoOriginal.current = datos.medio_conocimiento_escuela;
      gradoOriginal.current = alumno.grado_actual ?? '';
      setForm(datos);
      setAcademicForm({
        apellido_paterno: alumno.apellido_paterno || '',
        apellido_materno: alumno.apellido_materno || '',
        nombres: alumno.nombres || '',
        grado_actual: alumno.grado_actual ?? '',
        turno: alumno.turno || 'MIXTO',
        estatus: alumno.estatus || 'ACTIVO',
        beca_tipo: alumno.beca_tipo || 'NINGUNA',
        beca_porcentaje: alumno.beca_porcentaje || '0%',
        observaciones_pago_titulacion: alumno.observaciones_pago_titulacion || ''
      });
      setCpError(null);
    }
  }, [alumno, editing, buildFormWithConversion]);


  const handleChange = (name: CampoTextoDatosGenerales, value: string) => {
    setForm(prev => ({ ...prev, [name]: value }));
  };

  /** Valida y actualiza un campo de teléfono/celular:
   *  - Solo permite dígitos y los espacios del formato
   *  - Muestra el valor tal cual (no silencia) para que el usuario vea el error
   *  - Formatea automáticamente XX XXXX XXXX cuando hay 10 dígitos exactos
   */
  const handlePhoneChange = (name: 'telefono' | 'celular', raw: string) => {
    // Extraer dígitos del valor ingresado
    const digits = raw.replace(/\D/g, '');
    const hasInvalidChars = /[^\d\s]/.test(raw); // letras, símbolos, etc.

    let displayed: string;
    let error: string | undefined;

    if (hasInvalidChars) {
      // Mostrar el valor crudo para que el usuario vea qué escribió mal
      displayed = raw.slice(0, 20);
      error = 'Solo se permiten dígitos (0–9)';
    } else if (digits.length > 10) {
      displayed = raw.slice(0, 14); // evitar desborde
      error = 'Máximo 10 dígitos';
    } else {
      // Auto-formato: XX XXXX XXXX
      if (digits.length <= 2)       displayed = digits;
      else if (digits.length <= 6)  displayed = `${digits.slice(0,2)} ${digits.slice(2)}`;
      else                          displayed = `${digits.slice(0,2)} ${digits.slice(2,6)} ${digits.slice(6)}`;

      error = (digits.length > 0 && digits.length < 10)
        ? `Faltan ${10 - digits.length} dígito${10 - digits.length !== 1 ? 's' : ''}`
        : undefined;
    }

    handleChange(name, displayed);
    setContactErrors(prev => {
      const next = { ...prev };
      if (error) next[name] = error; else delete next[name];
      return next;
    });
  };

  const handleEmailChange = (value: string) => {
    handleChange('email', value);
    setContactErrors(prev => {
      const next = { ...prev };
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
        next.email = 'Correo electrónico no válido';
      } else {
        delete next.email;
      }
      return next;
    });
  };

  /** Busca el CP en la API y rellena municipio y estado automáticamente */
  const handleZipCodeChange = async (value: string) => {
    // Actualizar el campo CP en el form siempre
    setForm(prev => ({ ...prev, cp: value }));
    setCpError(null);

    if (value.length !== 5 || !/^\d{5}$/.test(value)) return;

    // Cancelar búsqueda previa si existe
    cpAbortRef.current?.abort();
    cpAbortRef.current = new AbortController();

    setCpLoading(true);
    try {
      const resultado = await lookupCP(value);
      if (resultado) {
        setForm(prev => ({
          ...prev,
          municipio: resultado.municipio,
          // Guardar el nombre largo en el form; se convierte a abrev al persistir
          estado: resultado.estadoNombre,
        }));
      } else {
        setCpError('C.P. no encontrado. Verifica el código postal.');
      }
    } catch {
      // Abortado intencionalmente → no mostrar error
    } finally {
      setCpLoading(false);
    }
  };

  const handleCancel = () => {
    setForm(buildForm(alumno));
    setAcademicForm({
      apellido_paterno: alumno.apellido_paterno || '',
      apellido_materno: alumno.apellido_materno || '',
      nombres: alumno.nombres || '',
      grado_actual: alumno.grado_actual ?? '',
      turno: alumno.turno || 'MIXTO',
      estatus: alumno.estatus || 'ACTIVO',
      beca_tipo: alumno.beca_tipo || 'NINGUNA',
      beca_porcentaje: alumno.beca_porcentaje || '0%',
      observaciones_pago_titulacion: alumno.observaciones_pago_titulacion || ''
    });
    setEditing(false);
    setCurpStatus('idle');
  };

  /** Valida la CURP contra RENAPO. Estrategia:
   * 1. Si la API devuelve la CURP oficial (18 chars) → auto-rellena el campo.
   * 2. Si no la devuelve → compara datos demográficos (apellido, nombre).
   * En ambos casos actualiza el estado de validación correctamente.
   */
  const handleValidarCurp = async () => {
    const curpInput = form.curp.toUpperCase().trim();
    if (curpInput.length !== 18) {
      toast.error('La CURP debe tener exactamente 18 caracteres antes de validar.');
      return;
    }

    const apiKey = import.meta.env.VITE_RAPIDAPI_CURP_KEY as string | undefined;
    if (!apiKey || apiKey === 'TU_API_KEY_AQUI') {
      toast.error('Configura VITE_RAPIDAPI_CURP_KEY en el archivo .env para usar esta función.');
      return;
    }

    // Helper de normalización para comparaciones demográficas
    const normStr = (s: string) =>
      (s ?? '').toUpperCase()
        .replace(/Ñ/g, 'X')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z0-9]/g, '');

    await toast.promise(
      (async () => {
        const HOST = 'curp-mexico1.p.rapidapi.com';
        const res = await fetch(
          `https://${HOST}/porCurp/${encodeURIComponent(curpInput)}`,
          {
            method: 'GET',
            headers: {
              'x-rapidapi-host': HOST,
              'x-rapidapi-key': apiKey,
              'Content-Type': 'application/json',
            },
            signal: AbortSignal.timeout(10000),
          }
        );

        if (!res.ok) {
          let body = '';
          try { body = await res.text(); } catch { /* ignore */ }
          throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 120)}` : ''}`);
        }

        const data = await res.json();

        // ── Detectar error explícito de RENAPO ────────────────────────────
        const esErrorRENAPO =
          data?.error === true ||
          (typeof data?.message === 'string' && data.message.toLowerCase().includes('no encontr')) ||
          (typeof data?.status === 'string' && data.status.toLowerCase() === 'error');

        if (esErrorRENAPO) throw new Error('no_encontrada');

        // ── Extraer CURP oficial de la respuesta (distintas estructuras) ──
        const curpOficial: string | undefined =
          (data?.curp ?? data?.data?.curp ?? data?.result?.curp ?? data?.CURP)
            ?.toString().toUpperCase();

        // ── RUTA 1: La API devuelve la CURP oficial → auto-rellenar campo ─
        if (curpOficial && curpOficial.length === 18) {
          const fueActualizada = curpOficial !== curpInput;
          setForm(prev => ({ ...prev, curp: curpOficial }));
          setCurpStatus('ok');
          return { _autoFilled: fueActualizada, _curpOficial: curpOficial };
        }

        // ── RUTA 2: Fallback — comparación demográfica ────────────────────
        const ap1API: string =
          data?.primerApellido ?? data?.apellidoPaterno ?? data?.primer_apellido ??
          data?.data?.primerApellido ?? '';
        const nombreAPI: string =
          data?.nombres ?? data?.nombre ?? data?.data?.nombres ?? '';

        const ap1Local = normStr(alumno.apellido_paterno ?? '').slice(0, 5);
        const ap1Remote = normStr(ap1API).slice(0, 5);
        const coincideAp1 = !ap1API || ap1Local === ap1Remote;

        const nomLocal = normStr(alumno.nombres ?? '').slice(0, 3);
        const nomRemote = normStr(nombreAPI).slice(0, 3);
        const coincideNom = !nombreAPI || nomLocal === nomRemote;

        // Comparar primeros 16 chars de la CURP ingresada vs la recibida
        const curpAPI16   = curpOficial ? curpOficial.slice(0, 16) : '';
        const coincideBase = !curpAPI16 || normStr(curpInput.slice(0, 16)) === normStr(curpAPI16);

        if (curpAPI16 && !coincideBase) throw new Error('no_coincide');
        if ((ap1API || nombreAPI) && !coincideAp1 && !coincideNom) throw new Error('no_coincide');

        setCurpStatus('ok');
        return { _autoFilled: false, _curpOficial: curpInput, _demografico: true };
      })(),
      {
        loading: 'Consultando RENAPO…',
        success: (result: any) => {
          if (result?._autoFilled)
            return `✅ CURP oficial obtenida de RENAPO y actualizada: ${result._curpOficial}`;
          if (result?._demografico)
            return 'CURP verificada por datos demográficos en RENAPO ✅';
          return 'CURP validada y certificada en RENAPO ✅';
        },
        error: (err: Error) => {
          if (err.message === 'no_encontrada')
            return 'La CURP no existe en los registros oficiales de RENAPO';
          if (err.message === 'no_coincide')
            return 'Los datos de RENAPO no coinciden con los del alumno (revisa la homoclave o el nombre)';
          return `Error de red: ${err.message}`;
        },
      }
    ).catch(() => setCurpStatus('error'));
  };

  /** Autocompleta los primeros 16 dígitos de la CURP con diagnóstico de campos faltantes */
  const handleAutoCurp = () => {
    // ── Diagnóstico previo ─────────────────────────────────────────────────
    const faltantes: string[] = [];
    if (!alumno.apellido_paterno?.trim()) faltantes.push('Apellido Paterno');
    if (!alumno.nombres?.trim())          faltantes.push('Nombre(s)');
    if (!form.fecha_nacimiento)           faltantes.push('Fecha de Nacimiento');
    if (!form.sexo)                       faltantes.push('Sexo');
    if (!form.estado_nacimiento)          faltantes.push('Estado de Nacimiento');

    if (faltantes.length > 0) {
      toast.error(`Falta información para calcular la CURP: ${faltantes.join(', ')}.`);
      return;
    }

    const base16 = calcularCURP({
      apellido_paterno:  alumno.apellido_paterno,
      apellido_materno:  alumno.apellido_materno ?? '',
      nombres:           alumno.nombres,
      fecha_nacimiento:  form.fecha_nacimiento,
      sexo:              form.sexo,
      // Pasar el nombre largo; calcularCURP lo convierte internamente via estadoAbrev
      estado_nacimiento: form.estado_nacimiento,
      estadoAbrev:       getStateAbbr,
    });

    if (base16) {
      let curp18: string;
      let dig17Inferido = false;

      if (form.curp.length === 18) {
        // La CURP ya tiene 18 chars: recalcular los primeros 16, conservar dígito 17 conocido, recalcular dígito 18
        const dig17 = form.curp[16]; // índice 16 — asignado por RENAPO
        const dig18 = calcularDigitoVerificador(base16 + dig17);
        curp18 = (base16 + dig17 + dig18).toUpperCase();
      } else if (form.curp.length === 17) {
        // Solo falta el dígito verificador — usar el dígito 17 ya ingresado
        const dig17 = form.curp[16];
        const dig18 = calcularDigitoVerificador(base16 + dig17);
        curp18 = (base16 + dig17 + dig18).toUpperCase();
      } else {
        // Sin homoclave previa: inferir dígito 17 según siglo de nacimiento.
        // '0' para nacidos antes del 2000 · 'A' para nacidos desde el 2000.
        // Correcto para la gran mayoría de personas (sin homonimia con RENAPO).
        const dig17 = inferirDigito17(form.fecha_nacimiento);
        const dig18 = calcularDigitoVerificador(base16 + dig17);
        curp18 = (base16 + dig17 + dig18).toUpperCase();
        dig17Inferido = true;
      }

      setForm(prev => ({ ...prev, curp: curp18 }));
      setCurpStatus('idle');

      if (dig17Inferido) {
        toast(
          `CURP estimada: ${curp18.slice(0,4)} ${curp18.slice(4,10)} ${curp18.slice(10,16)} ${curp18.slice(16)}\n` +
          `ℹ️ Posición 17 estimada ('${curp18[16]}'). Correcto para la mayoría de casos (sin homonimia). ` +
          `Usa "Validar en RENAPO" para confirmar y obtener la CURP oficial definitiva.`,
          { duration: 9000, icon: 'ℹ️' }
        );
      } else {
        toast.success(
          `CURP recalculada: ${curp18.slice(0,4)} ${curp18.slice(4,10)} ${curp18.slice(10,16)} ${curp18.slice(16)} ✓`,
          { duration: 5000 }
        );
      }
    } else {
      toast.error('No fue posible calcular la CURP. Verifica que los datos sean correctos.');
    }
  };

  const handleSave = async () => {
    // ── Bloquear si hay errores de validación de contacto ──
    const errKeys = Object.keys(contactErrors) as (keyof typeof contactErrors)[];
    if (errKeys.length > 0) {
      const campos = errKeys.map(k =>
        k === 'telefono' ? 'Teléfono' : k === 'celular' ? 'Celular' : 'Correo'
      ).join(', ');
      toast.error(`Corrige los errores antes de guardar: ${campos}`);
      return;
    }
    const {
      fecha_terminacion_procedencia: fechaTerminacion,
      medio_conocimiento_escuela: medioConocimiento,
      ...datosGenerales
    } = form;
    if (fechaTerminacionInput.current?.validity.badInput
      || (fechaTerminacion && !isMatch(fechaTerminacion, 'yyyy-MM-dd'))) {
      toast.error('Revisa la fecha de terminación de los estudios de procedencia.');
      fechaTerminacionInput.current?.focus();
      return;
    }
    if (!esSeleccionMediosValida(medioConocimiento)) {
      toast.error('Revisa cómo se enteró de la escuela. «No especificó» se selecciona por sí sola.');
      return;
    }
    setSaving(true);
    // Normalizar: si string vacío → null para campos opcionales
    const payload: Partial<Alumno> = {};
    (Object.keys(datosGenerales) as (keyof typeof datosGenerales)[]).forEach(k => {
      const v = datosGenerales[k];
      (payload as any)[k] = (v === '' || v === undefined) ? null : v;
    });
    if (fechaTerminacion !== fechaTerminacionOriginal.current) {
      payload.fecha_terminacion_procedencia = fechaTerminacion || null;
    }
    const mediosOriginales = medioConocimientoOriginal.current;
    if (medioConocimiento.length !== mediosOriginales.length
      || medioConocimiento.some(medio => !mediosOriginales.includes(medio))) {
      payload.medio_conocimiento_escuela = medioConocimiento.length ? medioConocimiento : null;
    }
    // CURP siempre en mayúsculas
    if (payload.curp) payload.curp = (payload.curp as string).toUpperCase();
    // Matrícula en mayúsculas
    if (payload.matricula) payload.matricula = (payload.matricula as string).toUpperCase();

    // Castear sexo: '' → null, 'H'/'M' → mantener
    if ('sexo' in payload) {
      const s = payload.sexo as string | null;
      (payload as any).sexo = (s === 'H' || s === 'M') ? s : null;
      (payload as any).id_sexo = (s === 'H') ? 251 : (s === 'M' ? 250 : null);
    }

    // Convertir los 3 campos de estado (nombre largo) → abreviatura GES 4 al persistir
    const toAbrev = (campo: keyof typeof payload) => {
      const v = payload[campo] as string | null;
      if (v) {
        const abrev = getStateAbbr(v);
        if (abrev) (payload as any)[campo] = abrev;
      }
    };
    toAbrev('estado');
    toAbrev('estado_nacimiento');
    toAbrev('estado_escolaridad');

    const buildNombreCompleto = (pat?: string, mat?: string | null, nom?: string) =>
      [pat, mat, nom].filter(Boolean).map(s => s!.trim().toUpperCase()).join(' ');

    const payloadConSync = {
      ...payload,
      apellido_paterno: academicForm.apellido_paterno.trim().toUpperCase(),
      apellido_materno: academicForm.apellido_materno.trim().toUpperCase() || null,
      nombres: academicForm.nombres.trim().toUpperCase(),
      nombre_completo: buildNombreCompleto(academicForm.apellido_paterno, academicForm.apellido_materno, academicForm.nombres),
      ...(normalizeGrado(academicForm.grado_actual) !== normalizeGrado(gradoOriginal.current)
        ? { grado_actual: academicForm.grado_actual } : {}),
      turno: academicForm.turno,
      beca_tipo: academicForm.beca_tipo,
      beca_porcentaje: academicForm.beca_porcentaje,
      observaciones_pago_titulacion: academicForm.observaciones_pago_titulacion || null,
      sincronizado_el: new Date().toISOString()
    };
    const { error } = await supabase.from('alumnos').update(payloadConSync).eq('id', alumno.id);
    setSaving(false);
    if (error) {
      toast.error(`Error al guardar: ${error.message}`);
    } else {
      toast.success('Datos guardados correctamente.');
      setEditing(false);
      onAlumnoUpdated();
    }
  };

  // Edad calculada
  const edad = calcularEdad(form.fecha_nacimiento);
  const gradosCatalogo = catalogos?.grados?.length ? catalogos.grados : ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'EGRESADO'];
  const gradoSeleccionado = opcionCatalogoGrado(academicForm.grado_actual, gradosCatalogo);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="p-5 sm:p-8">


      {/* ── Barra de acciones ─────────────────────────────────────────── */}
      <div className="ui-cabecera-seccion mb-6">
        <div>
          <h2 className="ui-seccion [color:var(--ui-texto)]">
            Datos generales
          </h2>
          <p className="text-sm ui-texto-secundario mt-0.5" style={{ fontFamily: 'var(--font-ui)' }}>
            Información personal, de contacto y académica de procedencia.
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {editing ? (
              <>
                <button
                  onClick={handleCancel}
                  disabled={saving}
                  className="ui-boton ui-boton-secundario"
                  style={{ fontFamily: 'var(--font-ui)' }}
                >
                  <X size={14} /> Cancelar
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || Object.keys(contactErrors).length > 0}
                  title={Object.keys(contactErrors).length > 0 ? 'Corrige los errores de contacto antes de guardar' : ''}
                  className="ui-boton ui-boton-primario"
                  style={{ fontFamily: 'var(--font-ui)' }}
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  {saving ? 'Guardando…' : Object.keys(contactErrors).length > 0 ? 'Errores de contacto' : 'Guardar'}
                </button>
              </>
            ) : (
              <button
                onClick={() => setEditing(true)}
                disabled={cargandoDetalle || Boolean(errorDetalle)}
                title={cargandoDetalle ? 'Cargando datos completos…' : errorDetalle || ''}
                className="ui-boton ui-boton-primario disabled:opacity-60 disabled:cursor-not-allowed"
                style={{ fontFamily: 'var(--font-ui)' }}
              >
                {cargandoDetalle ? <Loader2 size={14} className="animate-spin" /> : <Edit2 size={14} />}
                {cargandoDetalle ? 'Cargando…' : 'Editar'}
              </button>
            )}
          </div>
        )}
      </div>

      {cargandoDetalle && (
        <p role="status" className="mb-4 text-xs ui-texto-secundario flex items-center gap-2">
          <Loader2 size={13} className="animate-spin" /> Cargando datos personales completos del expediente…
        </p>
      )}
      {errorDetalle && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2">
          <span>{errorDetalle}</span>
          <button type="button" className="underline font-semibold" onClick={() => setReintentoDetalle(v => v + 1)}>
            Reintentar
          </button>
        </div>
      )}

      <ResumenProgramaAlumno programas={programas} cargando={loadingProgramas} error={errorProgramas} onVerTrayectoria={onVerTrayectoria}/>

      {/* ── Sincronización Legada ─────────────────────────────────────── */}
      {isAdmin && editing && (
        <div className="mb-6 bg-blue-50/50 dark:bg-[#1c2228] border border-blue-100 dark:border-[rgba(255,255,255,0.08)] rounded-[12px] p-4">
          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1">
              <label htmlFor="ficha-busqueda-legado" className="mb-2 flex items-center gap-2 text-sm font-semibold ui-enlace">
                <Search size={14} /> Sincronización con el sistema legado
              </label>
              <input 
                type="text" 
                id="ficha-busqueda-legado"
                value={terminoBusqueda}
                onChange={e => setTerminoBusqueda(e.target.value)}
                placeholder="Nombre del alumno..."
                className="ui-campo w-full"
                style={{ fontFamily: 'var(--font-ui)' }}
              />
            </div>
            <button
              type="button"
              onClick={handleBuscarGES}
              disabled={buscandoGes || !terminoBusqueda.trim()}
              className="ui-boton ui-boton-secundario"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {buscandoGes ? <Loader2 size={16} className="animate-spin" /> : 'Buscar coincidencias'}
            </button>
          </div>
          
          {resultadosGes.length > 0 && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
              {resultadosGes.map((r, i) => (
                <div 
                  key={i}
                  onClick={() => handleSeleccionarAlumno(r)}
                  className="bg-white dark:bg-[#181e25] border border-blue-100 dark:border-[rgba(255,255,255,0.08)] p-3 rounded-[8px] cursor-pointer hover:border-[#1456f0] hover:shadow-sm transition-all"
                >
                  <p className="text-sm font-bold text-[#222222] dark:text-gray-100 mb-1 leading-tight">{r.nombre_completo}</p>
                  <div className="flex flex-wrap gap-2 text-[10px] text-[#8e8e93] font-semibold uppercase tracking-wider">
                    {r.matricula && <span>🎓 {r.matricula}</span>}
                    {r.licenciatura && <span>📚 {r.licenciatura}</span>}
                    {r.curp && <span>🆔 {r.curp}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Sección 1: Situación Académica y Escolar (Nueva Sección Unificada) ───────── */}
      <Section icon={<GraduationCap size={15} />} title="Situación académica">
        {/* Nombre estructurado en modo edición */}
        {editing ? (
          <>
            <div>
              <label className="block text-sm font-semibold ui-texto-secundario mb-1">
                Apellido Paterno <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={academicForm.apellido_paterno}
                onChange={e => setAcademicForm(prev => ({ ...prev, apellido_paterno: e.target.value.toUpperCase() }))}
                className="ui-campo w-full"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold ui-texto-secundario mb-1">
                Apellido Materno
              </label>
              <input
                type="text"
                value={academicForm.apellido_materno}
                onChange={e => setAcademicForm(prev => ({ ...prev, apellido_materno: e.target.value.toUpperCase() }))}
                className="ui-campo w-full"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold ui-texto-secundario mb-1">
                Nombre(s) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={academicForm.nombres}
                onChange={e => setAcademicForm(prev => ({ ...prev, nombres: e.target.value.toUpperCase() }))}
                className="ui-campo w-full"
              />
            </div>
          </>
        ) : (
          <div className="sm:col-span-2 xl:col-span-3 mb-1">
            <span className="text-sm font-semibold ui-texto-secundario block mb-0.5">Nombre Completo</span>
            <p className="text-sm font-bold text-[#222222] dark:text-gray-100">{alumno.nombre_completo}</p>
          </div>
        )}

        {/* Grado */}
        <div>
          <label htmlFor={editing ? gradoId : undefined} className="block text-sm font-semibold ui-texto-secundario mb-1">Grado actual</label>
          {editing ? (
            <select
              id={gradoId}
              value={gradoSeleccionado}
              onChange={e => setAcademicForm(prev => ({ ...prev, grado_actual: e.target.value }))}
              className="ui-campo w-full"
            >
              <option value="" disabled>Sin grado registrado</option>
              {gradoSeleccionado && !gradosCatalogo.includes(gradoSeleccionado) && (
                <option value={gradoSeleccionado}>{formatGrado(gradoSeleccionado)}</option>
              )}
              {gradosCatalogo.map(g => (
                <option key={g} value={g}>{formatGrado(g)}</option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 font-semibold">{formatGrado(academicForm.grado_actual) || '—'}</p>
          )}
        </div>

        {/* Turno */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1">Turno</label>
          {editing ? (
            <select
              value={academicForm.turno}
              onChange={e => setAcademicForm(prev => ({ ...prev, turno: e.target.value }))}
              className="ui-campo w-full"
            >
              {(catalogos?.turnos || ['MATUTINO', 'VESPERTINO', 'MIXTO', 'SABATINO']).map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 font-semibold">{academicForm.turno || '—'}</p>
          )}
        </div>

        {/* Estatus institucional */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1">
            Estatus Institucional
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border ${
              (alumno.estatus || academicForm.estatus) === 'ACTIVO' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50' :
              (alumno.estatus || academicForm.estatus) === 'BAJA' ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border-rose-200 dark:border-rose-800/50' :
              ((alumno.estatus || academicForm.estatus) === 'TITULADO' || (alumno.estatus || academicForm.estatus) === 'EGRESADO TITULADO') ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400 border-purple-200 dark:border-purple-800/50' :
              'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400 border-blue-200 dark:border-blue-800/50'
            }`}>
              <ShieldCheck size={13} className="shrink-0" />
              {(alumno.estatus || academicForm.estatus) === 'EGRESADO TITULADO' ? 'TITULADO' : (alumno.estatus || academicForm.estatus || 'ACTIVO')}
            </span>

          </div>
          {editing && (
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1 leading-tight">
              Calculado automáticamente a partir de sus programas académicos.
            </p>
          )}
        </div>

        {/* Beca Tipo y Porcentaje */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1">Beca</label>
          {editing ? (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={academicForm.beca_tipo}
                onChange={e => setAcademicForm(prev => ({ ...prev, beca_tipo: e.target.value }))}
                className="border border-gray-300 dark:border-[rgba(255,255,255,0.08)] rounded-[8px] px-2 py-1.5 text-xs bg-white dark:bg-[#1c2228] text-gray-900 dark:text-gray-100"
              >
                {(catalogos?.beca_tipos || ['NINGUNA', 'ACADEMICA', 'DEPORTIVA', 'CONVENIO']).map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              <select
                value={academicForm.beca_porcentaje}
                onChange={e => setAcademicForm(prev => ({ ...prev, beca_porcentaje: e.target.value }))}
                className="border border-gray-300 dark:border-[rgba(255,255,255,0.08)] rounded-[8px] px-2 py-1.5 text-xs bg-white dark:bg-[#1c2228] text-gray-900 dark:text-gray-100"
              >
                {(catalogos?.beca_porcentajes || ['0%', '10%', '15%', '20%', '25%', '30%', '40%', '50%', '100%']).map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 font-medium">
              {academicForm.beca_tipo !== 'NINGUNA' ? `${academicForm.beca_tipo} (${academicForm.beca_porcentaje})` : 'Sin beca (0%)'}
            </p>
          )}
        </div>

        {/* Observaciones de pago / titulación */}
        <div className="sm:col-span-2">
          <label className="block text-sm font-semibold ui-texto-secundario mb-1">Observaciones académicas o de pago</label>
          {editing ? (
            <input
              type="text"
              value={academicForm.observaciones_pago_titulacion}
              onChange={e => setAcademicForm(prev => ({ ...prev, observaciones_pago_titulacion: e.target.value }))}
              placeholder="Notas u observaciones de titulación..."
              className="ui-campo w-full"
            />
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 italic">
              {academicForm.observaciones_pago_titulacion || 'Sin observaciones'}
            </p>
          )}
        </div>
      </Section>

      {/* ── Sección: Nacimiento ───────────────────────────────────────── */}
      {!hideSensibleData && (
        <Section icon={<Baby size={15} />} title="Nacimiento">
          <div>
            <label
              className="block text-sm font-semibold ui-texto-secundario mb-1"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              Fecha de Nacimiento
            </label>
            {editing ? (
              <input
                type="date"
                value={form.fecha_nacimiento ?? ''}
                onChange={e => handleChange('fecha_nacimiento', e.target.value)}
                className="ui-campo w-full"
                style={{ fontFamily: 'var(--font-ui)' }}
              />
            ) : (
              <p className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]" style={{ fontFamily: 'var(--font-ui)' }}>
                {form.fecha_nacimiento
                  ? <>{formatFecha(form.fecha_nacimiento)} <span className="ml-2 text-[#8e8e93] dark:text-[#6b7280]">({edad !== null ? `${edad} años` : '—'})</span></>
                  : <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>
                }
              </p>
            )}
            {/* Edad inline en modo edición */}
            {editing && edad !== null && (
              <p className="text-sm ui-texto-secundario mt-1 pl-1" style={{ fontFamily: 'var(--font-ui)' }}>
                Edad calculada: <strong className="text-[#1456f0] dark:text-[#60a5fa]">{edad} años</strong>
              </p>
            )}
          </div>
          <StateSelector
            label="Estado de Nacimiento"
            value={form.estado_nacimiento}
            editing={editing}
            onChange={v => handleChange('estado_nacimiento', v)}
          />
          <Field
            label="Nacionalidad"
            name="nacionalidad"
            value={form.nacionalidad}
            editing={editing}
            onChange={handleChange}
            placeholder="MEXICANA"
          />
          <SelectField
            label="Sexo"
            name="sexo"
            value={form.sexo}
            editing={editing}
            onChange={handleChange}
            options={[
              { value: 'H', label: 'Hombre' },
              { value: 'M', label: 'Mujer' },
            ]}
          />
        </Section>
      )}


      {/* ── Sección: Identificación ───────────────────────────────────── */}
      <Section icon={<IdCard size={15} />} title="Identificación">
        <Field
          label="Matrícula (Sistema Legado)"
          name="matricula"
          value={form.matricula}
          editing={editing}
          onChange={handleChange}
          maxLength={30}
          placeholder="Ej. 2024001"
        />
        {/* ── Campo CURP con validación RENAPO ── */}
        <div className="sm:col-span-2">
          <label
            className="block text-sm font-semibold ui-texto-secundario mb-1"
            style={{ fontFamily: 'var(--font-ui)' }}
          >
            CURP
            {curpStatus === 'ok' && (
              <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck size={11} /> Verificada en RENAPO
              </span>
            )}
            {curpStatus === 'error' && (
              <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold text-rose-500 dark:text-rose-400">
                <ShieldX size={11} /> No encontrada
              </span>
            )}
          </label>

          {editing ? (
            <div className="space-y-2">
              {/* Input + botón validar */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.curp}
                  onChange={e => {
                    let val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18);
                    // Si el usuario acaba de escribir el dígito 17, auto-calcular el dígito 18
                    if (val.length === 17) {
                      const dig18 = calcularDigitoVerificador(val);
                      val = val + dig18;
                    }
                    handleChange('curp', val);
                    setCurpStatus('idle');
                  }}
                  maxLength={18}
                  placeholder="18 caracteres alfanuméricos"
                  className={`flex-1 px-3 py-2 rounded-[8px] bg-white dark:bg-[#181e25] border text-sm font-mono tracking-widest text-[#222222] dark:text-gray-100 outline-none focus:ring-2 transition-shadow uppercase ${
                    curpStatus === 'ok'
                      ? 'border-emerald-400 dark:border-emerald-600 focus:ring-emerald-400/30'
                      : curpStatus === 'error'
                      ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-400/30'
                      : 'border-[#e5e7eb] dark:border-[rgba(255,255,255,0.12)] focus:ring-[#3b82f6]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                />
                <button
                  type="button"
                  onClick={handleValidarCurp}
                  disabled={form.curp.length !== 18}
                  title="Validar en RENAPO vía API"
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-[8px] border transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed
                    text-[#1456f0] dark:text-[#60a5fa] border-[#1456f0]/40 dark:border-[#60a5fa]/40
                    hover:bg-[#1456f0]/8 dark:hover:bg-[#60a5fa]/10 active:scale-95"
                  style={{ fontFamily: 'var(--font-ui)' }}
                >
                  <ShieldCheck size={13} />
                  <span className="hidden sm:inline">Validar en RENAPO</span>
                  <span className="sm:hidden">RENAPO</span>
                </button>
              </div>

              {/* Botón de autocalculo */}
              <button
                type="button"
                onClick={handleAutoCurp}
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#8e8e93] dark:text-[#6b7280] hover:text-[#1456f0] dark:hover:text-[#60a5fa] transition-colors"
                style={{ fontFamily: 'var(--font-ui)' }}
              >
                <Wand2 size={11} />
                Autocompletar desde datos del alumno
              </button>
            </div>
          ) : (
            <p
              className="flex items-center gap-2 text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px] font-mono tracking-widest"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {form.curp
                ? <>{form.curp.toUpperCase()} {curpStatus === 'ok' && <ShieldCheck size={14} className="text-emerald-500 shrink-0" />}</>
                : <span className="text-[#c0c0c8] dark:text-[#4b5563] italic font-normal tracking-normal">Sin dato</span>
              }
            </p>
          )}
        </div>
      </Section>


      {/* ── Sección: Domicilio ────────────────────────────────────────── */}
      {!hideSensibleData && (
        <Section icon={<MapPin size={15} />} title="Domicilio">
          <Field
            label="Calle y Número"
            name="domicilio"
            value={form.domicilio}
            editing={editing}
            onChange={handleChange}
            placeholder="Av. Ejemplo 123, Col. Centro"
            colSpan={2}
          />

          {/* ── Campo C.P. con autocomplete ── */}
          <div>
            <label
              className="block text-sm font-semibold ui-texto-secundario mb-1"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              C.P.
            </label>
            {editing ? (
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.cp}
                  onChange={e => handleZipCodeChange(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="01234"
                  maxLength={5}
                  className={`w-full px-3 py-2 pr-9 rounded-[8px] bg-white dark:bg-[#181e25] border text-sm text-[#222222] dark:text-gray-100 outline-none focus:ring-2 transition-shadow ${
                    cpError
                      ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-400/30'
                      : 'border-[#e5e7eb] dark:border-[rgba(255,255,255,0.12)] focus:ring-[#3b82f6]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                />
                <div className="absolute inset-y-0 right-2 flex items-center pointer-events-none">
                  {cpLoading
                    ? <Loader2 size={14} className="text-[#3b82f6] animate-spin" />
                    : <Search size={14} className="text-[#8e8e93]" />}
                </div>
              </div>
            ) : (
              <p
                className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]"
                style={{ fontFamily: 'var(--font-ui)' }}
              >
                {form.cp || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
              </p>
            )}
            {cpError && editing && (
              <p className="text-xs text-rose-500 dark:text-rose-400 mt-1 pl-1" style={{ fontFamily: 'var(--font-ui)' }}>
                {cpError}
              </p>
            )}
            {!cpError && editing && form.cp.length === 5 && !cpLoading && form.municipio && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 pl-1 flex items-center gap-1" style={{ fontFamily: 'var(--font-ui)' }}>
                <CheckCircle size={11} /> Dirección autocompletada
              </p>
            )}
          </div>

          {/* Municipio — solo lectura, se rellena desde la API del CP */}
          <div>
            <label
              className="block text-sm font-semibold ui-texto-secundario mb-1"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              Municipio / Alcaldía
              {editing && (
                <span className="ml-2 text-[10px] text-[#8e8e93] dark:text-[#6b7280] normal-case font-normal">
                  (se llena con el C.P.)
                </span>
              )}
            </label>
            <p
              className={`text-sm px-3 py-2 min-h-[38px] rounded-[8px] break-words ${
                editing
                  ? 'bg-[#f8f9ff] dark:bg-[#181e25]/60 border border-dashed border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] text-[#45515e] dark:text-[#8e8e93]'
                  : 'text-[#222222] dark:text-gray-100 px-1'
              }`}
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {form.municipio || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
            </p>
          </div>

          {/* Estado — solo lectura, se rellena desde la API del CP */}
          <div>
            <label
              className="block text-sm font-semibold ui-texto-secundario mb-1"
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              Estado
              {editing && (
                <span className="ml-2 text-[10px] text-[#8e8e93] dark:text-[#6b7280] normal-case font-normal">
                  (se llena con el C.P.)
                </span>
              )}
              {getStateAbbr(form.estado) && (
                <span className="ml-2 text-[10px] font-bold text-[#1456f0]/60 dark:text-[#60a5fa]/60 uppercase tracking-wider">
                  → GES4: {getStateAbbr(form.estado)}
                </span>
              )}
            </label>
            <p
              className={`text-sm px-3 py-2 min-h-[38px] rounded-[8px] ${
                editing
                  ? 'bg-[#f8f9ff] dark:bg-[#181e25]/60 border border-dashed border-[#e5e7eb] dark:border-[rgba(255,255,255,0.08)] text-[#45515e] dark:text-[#8e8e93]'
                  : 'text-[#222222] dark:text-gray-100 px-1'
              }`}
              style={{ fontFamily: 'var(--font-ui)' }}
            >
              {form.estado || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
            </p>
          </div>
        </Section>
      )}

      {/* ── Sección: Contacto ─────────────────────────────────────────── */}
      <Section icon={<Phone size={15} />} title="Contacto">

        {/* ── Teléfono fijo ── */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1" style={{ fontFamily: 'var(--font-ui)' }}>
            Teléfono (fijo)
          </label>
          {editing ? (
            <>
              <div className="relative">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.telefono}
                  onChange={e => handlePhoneChange('telefono', e.target.value)}
                  maxLength={20}
                  placeholder="55 1234 5678"
                  className={`w-full px-3 py-2 pr-8 rounded-[8px] bg-white dark:bg-[#181e25] border text-sm text-[#222222] dark:text-gray-100 outline-none focus:ring-2 transition-shadow ${
                    contactErrors.telefono
                      ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-400/30'
                      : form.telefono && !contactErrors.telefono
                      ? 'border-emerald-400 dark:border-emerald-500 focus:ring-emerald-400/30'
                      : 'border-[#e5e7eb] dark:border-[rgba(255,255,255,0.12)] focus:ring-[#3b82f6]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                />
                {form.telefono && (
                  <span className="absolute inset-y-0 right-2 flex items-center pointer-events-none">
                    {contactErrors.telefono
                      ? <AlertCircle size={13} className="text-rose-400" />
                      : <CheckCircle size={13} className="text-emerald-500" />}
                  </span>
                )}
              </div>
              {contactErrors.telefono && (
                <p className="text-xs text-rose-500 dark:text-rose-400 mt-1 pl-1 flex items-center gap-1" style={{ fontFamily: 'var(--font-ui)' }}>
                  <AlertCircle size={10} /> {contactErrors.telefono}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]" style={{ fontFamily: 'var(--font-ui)' }}>
              {form.telefono || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
            </p>
          )}
        </div>

        {/* ── Celular ── */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1" style={{ fontFamily: 'var(--font-ui)' }}>
            Celular
          </label>
          {editing ? (
            <>
              <div className="relative">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={form.celular}
                  onChange={e => handlePhoneChange('celular', e.target.value)}
                  maxLength={20}
                  placeholder="55 9876 5432"
                  className={`w-full px-3 py-2 pr-8 rounded-[8px] bg-white dark:bg-[#181e25] border text-sm text-[#222222] dark:text-gray-100 outline-none focus:ring-2 transition-shadow ${
                    contactErrors.celular
                      ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-400/30'
                      : form.celular && !contactErrors.celular
                      ? 'border-emerald-400 dark:border-emerald-500 focus:ring-emerald-400/30'
                      : 'border-[#e5e7eb] dark:border-[rgba(255,255,255,0.12)] focus:ring-[#3b82f6]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                />
                {form.celular && (
                  <span className="absolute inset-y-0 right-2 flex items-center pointer-events-none">
                    {contactErrors.celular
                      ? <AlertCircle size={13} className="text-rose-400" />
                      : <CheckCircle size={13} className="text-emerald-500" />}
                  </span>
                )}
              </div>
              {contactErrors.celular && (
                <p className="text-xs text-rose-500 dark:text-rose-400 mt-1 pl-1 flex items-center gap-1" style={{ fontFamily: 'var(--font-ui)' }}>
                  <AlertCircle size={10} /> {contactErrors.celular}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px]" style={{ fontFamily: 'var(--font-ui)' }}>
              {form.celular || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
            </p>
          )}
        </div>

        {/* ── Correo electrónico ── */}
        <div>
          <label className="block text-sm font-semibold ui-texto-secundario mb-1" style={{ fontFamily: 'var(--font-ui)' }}>
            Correo Electrónico
          </label>
          {editing ? (
            <>
              <div className="relative">
                <input
                  type="email"
                  inputMode="email"
                  value={form.email}
                  onChange={e => handleEmailChange(e.target.value.trim())}
                  placeholder="alumno@ejemplo.com"
                  className={`w-full px-3 py-2 pr-8 rounded-[8px] bg-white dark:bg-[#181e25] border text-sm text-[#222222] dark:text-gray-100 outline-none focus:ring-2 transition-shadow ${
                    contactErrors.email
                      ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-400/30'
                      : form.email && !contactErrors.email
                      ? 'border-emerald-400 dark:border-emerald-500 focus:ring-emerald-400/30'
                      : 'border-[#e5e7eb] dark:border-[rgba(255,255,255,0.12)] focus:ring-[#3b82f6]'
                  }`}
                  style={{ fontFamily: 'var(--font-ui)' }}
                />
                {form.email && (
                  <span className="absolute inset-y-0 right-2 flex items-center pointer-events-none">
                    {contactErrors.email
                      ? <AlertCircle size={13} className="text-rose-400" />
                      : <CheckCircle size={13} className="text-emerald-500" />}
                  </span>
                )}
              </div>
              {contactErrors.email && (
                <p className="text-xs text-rose-500 dark:text-rose-400 mt-1 pl-1 flex items-center gap-1" style={{ fontFamily: 'var(--font-ui)' }}>
                  <AlertCircle size={10} /> {contactErrors.email}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-[#222222] dark:text-gray-100 px-1 py-1.5 min-h-[34px] break-all" style={{ fontFamily: 'var(--font-ui)' }}>
              {form.email || <span className="text-[#c0c0c8] dark:text-[#4b5563] italic">Sin dato</span>}
            </p>
          )}
        </div>

      </Section>

      {/* ── Sección: Escolaridad de Procedencia ──────────────────────── */}
      <Section icon={<School size={15} />} title="Escolaridad de procedencia">
        <Field
          label="Escuela de procedencia"
          name="escuela_procedencia"
          value={form.escuela_procedencia}
          editing={editing}
          onChange={handleChange}
          placeholder="Nombre de la preparatoria / bachillerato"
          className="sm:col-span-2 xl:col-span-1"
        />
        <StateSelector
          label="Estado de escolaridad"
          value={form.estado_escolaridad}
          editing={editing}
          onChange={v => handleChange('estado_escolaridad', v)}
        />
        <Field
          label={editing ? 'Fecha de terminación (opcional)' : 'Fecha de terminación'}
          name="fecha_terminacion_procedencia"
          type="date"
          value={form.fecha_terminacion_procedencia}
          editing={editing}
          onChange={handleChange}
          inputRef={fechaTerminacionInput}
        />
      </Section>

      {/* ── Sección: Datos Complementarios ───────────────────────────── */}
      <Section icon={<HeartHandshake size={15} />} title="Datos complementarios">
        <Field
          label="Discapacidad"
          name="discapacidad"
          value={form.discapacidad}
          editing={editing}
          onChange={handleChange}
          placeholder="Descripción o 'NINGUNA'"
          colSpan={2}
        />
        <Field
          label="Lengua Indígena"
          name="lengua_indigena"
          value={form.lengua_indigena}
          editing={editing}
          onChange={handleChange}
          placeholder="Ej. Náhuatl o 'NINGUNA'"
        />
        <MediosConocimientoEscuela
          seleccion={form.medio_conocimiento_escuela}
          onChange={editing ? seleccion => setForm(prev => ({ ...prev, medio_conocimiento_escuela: seleccion })) : undefined}
        />
      </Section>

      {/* ── Nota informativa (no admin) ───────────────────────────────── */}
      {!isAdmin && (
        <p className="mt-4 text-sm ui-texto-secundario text-center" style={{ fontFamily: 'var(--font-ui)' }}>
          Sólo los administradores pueden editar estos datos.
        </p>
      )}
      <ModalConfirmacion {...systemConfirmModal} />
    </div>
  );
}
