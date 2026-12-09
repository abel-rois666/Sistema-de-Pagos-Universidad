import type { ChangeEvent } from 'react';
import type { DatosActaImpresion } from '../../../titulacion/documentos/dominio';

type Campo = { id: keyof DatosActaImpresion; nombre: string; tipo?: 'time' | 'textarea'; max?: number };
const GENERALES: Campo[] = [
  { id: 'lugar', nombre: 'Lugar del acto', max: 120 },
  { id: 'hora', nombre: 'Hora del acto', tipo: 'time' },
];
const EXAMEN: Campo[] = [
  { id: 'tema', nombre: 'Tema de tesis o tesina', max: 220, tipo: 'textarea' },
  { id: 'resultado', nombre: 'Resultado asentado', max: 110 },
  { id: 'presidente', nombre: 'Presidencia del jurado', max: 85 },
  { id: 'secretario', nombre: 'Secretaría del jurado', max: 85 },
  { id: 'vocal', nombre: 'Vocalía del jurado', max: 85 },
];
const VISTO_BUENO: Campo[] = [
  { id: 'autoridad', nombre: 'Persona que da el visto bueno', max: 85 },
  { id: 'cargoAutoridad', nombre: 'Cargo de quien da el visto bueno', max: 75 },
];
const FUNDAMENTO: Campo = { id: 'fundamento', nombre: 'Fundamento normativo', max: 350, tipo: 'textarea' };

export default function DatosActaDocumento({ acta, esExamen, onChange }: {
  acta: DatosActaImpresion;
  esExamen: boolean;
  onChange: (dato: DatosActaImpresion) => void;
}) {
  return <section id="documentos-tit-datos-acta" tabIndex={-1} className="documentos-tit-panel documentos-tit-destino">
    <h2 className="ui-seccion">Datos para el acta</h2>
    <p className="ui-texto-secundario text-sm">La fecha, el libro, la foja y el folio se toman del expediente.</p>
    <div className="documentos-tit-campos">
      {[...GENERALES, ...(esExamen ? EXAMEN : []), FUNDAMENTO, ...VISTO_BUENO].map(({ id, nombre, tipo, max }) => {
        const control = { value: acta[id], maxLength: max,
          onChange: (evento: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...acta, [id]: evento.currentTarget.value }) };
        return <label key={id} className={tipo === 'textarea' ? 'documentos-tit-campo-amplio' : undefined}>
          <span>{nombre}</span>
          {tipo === 'textarea' ? <textarea {...control} rows={2} className="ui-campo" /> : <input {...control} type={tipo || 'text'} className="ui-campo" />}
        </label>;
      })}
    </div>
  </section>;
}
