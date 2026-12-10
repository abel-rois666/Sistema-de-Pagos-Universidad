import { useState, type ChangeEvent } from 'react';
import type { FirmanteEscolar } from '../../../services/firmantesEscolaresService';
import { FUNDAMENTOS_ACTA, type DatosActaImpresion } from '../../../titulacion/documentos/dominio';
import { ESTADOS_LIST } from '../../../utils/geoUtils';

type Campo = { id: keyof DatosActaImpresion; nombre: string; tipo?: 'textarea'; max: number };
const EXAMEN: Campo[] = [
  { id: 'tema', nombre: 'Tema de tesis o tesina', max: 220, tipo: 'textarea' },
  { id: 'resultado', nombre: 'Resultado asentado', max: 110 },
  { id: 'presidente', nombre: 'Presidencia del jurado', max: 85 },
  { id: 'secretario', nombre: 'Secretaría del jurado', max: 85 },
  { id: 'vocal', nombre: 'Vocalía del jurado', max: 85 },
];
const MINUTOS = Array.from({ length: 60 }, (_, valor) => String(valor).padStart(2, '0'));
const HORAS = MINUTOS.slice(0, 24);
const OTRO_FUNDAMENTO = 'personalizado';

export default function DatosActaDocumento({ acta, esExamen, personalRectoria, errorRectoria, reintentarRectoria, onChange }: {
  key?: string;
  acta: DatosActaImpresion;
  esExamen: boolean;
  personalRectoria: FirmanteEscolar[] | null;
  errorRectoria: string;
  reintentarRectoria: () => void;
  onChange: (datos: Partial<DatosActaImpresion>) => void;
}) {
  const [otroFundamento, setOtroFundamento] = useState(false);
  const [autoridadId, setAutoridadId] = useState('');
  const fundamentoCatalogado = FUNDAMENTOS_ACTA.find(articulo => articulo === acta.fundamento);
  const fundamentoPersonalizado = otroFundamento || Boolean(acta.fundamento && !fundamentoCatalogado);
  const [hora, minuto = '00'] = acta.hora.split(':');
  const coincidencias = personalRectoria?.filter(autoridadRectoria => autoridadRectoria.nombre === acta.autoridad && autoridadRectoria.cargo === acta.cargoAutoridad) ?? [];
  const autoridadElegida = coincidencias.length === 1 ? coincidencias[0] : coincidencias.find(autoridadRectoria => autoridadRectoria.id === autoridadId);
  const elegirAutoridad = (id: string) => {
    const autoridadRectoria = personalRectoria?.find(persona => persona.id === id);
    setAutoridadId(id);
    onChange({ autoridad: autoridadRectoria?.nombre || '', cargoAutoridad: autoridadRectoria?.cargo || '' });
  };

  return <section id="documentos-tit-datos-acta" tabIndex={-1} className="documentos-tit-panel documentos-tit-destino">
    <h2 className="ui-seccion">Datos para el acta</h2>
    <p className="ui-texto-secundario text-sm">La fecha del acto, el libro, la foja y el folio se toman del expediente. El número y la fecha del RVOE se toman del plan de estudios.</p>
    <div className="documentos-tit-campos">
      <label>
        <span>Lugar del acto</span>
        <select className="ui-campo w-full font-normal" value={acta.lugar} onChange={evento => onChange({ lugar: evento.currentTarget.value })}>
          <option value="">Selecciona una entidad</option>
          {ESTADOS_LIST.map(estado => <option key={estado.abbr} value={estado.nombre}>{estado.nombre}</option>)}
        </select>
      </label>
      <div role="group" aria-labelledby="acta-etiqueta-horario">
        <span id="acta-etiqueta-horario" className="block mb-1.5 text-sm font-semibold">Hora del acto (24 h)</span>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="Hora del acto" className="ui-campo w-full min-w-0" value={hora} onChange={evento => {
            const horaElegida = evento.currentTarget.value;
            onChange({ hora: horaElegida ? `${horaElegida}:${minuto}` : '' });
          }}>
            <option value="">Hora</option>
            {HORAS.map(valor => <option key={valor}>{valor}</option>)}
          </select>
          <select aria-label="Minutos del acto" className="ui-campo w-full min-w-0" value={minuto} disabled={!hora}
            onChange={evento => onChange({ hora: `${hora}:${evento.currentTarget.value}` })}>
            {MINUTOS.map(valor => <option key={valor}>{valor}</option>)}
          </select>
        </div>
      </div>
      <label className="documentos-tit-campo-amplio">
        <span>Fundamento normativo</span>
        <select className="ui-campo w-full font-normal" value={fundamentoPersonalizado ? OTRO_FUNDAMENTO : fundamentoCatalogado || ''}
          onChange={evento => {
            const valor = evento.currentTarget.value;
            setOtroFundamento(valor === OTRO_FUNDAMENTO);
            onChange({ fundamento: valor === OTRO_FUNDAMENTO ? '' : valor });
          }}>
          <option value="">Selecciona un artículo</option>
          {FUNDAMENTOS_ACTA.map(articulo => <option key={articulo}>{articulo}</option>)}
          <option value={OTRO_FUNDAMENTO}>Otro fundamento</option>
        </select>
      </label>
      {fundamentoPersonalizado && <label className="documentos-tit-campo-amplio">
        <span>Fundamento personalizado</span>
        <textarea className="ui-campo" rows={2} maxLength={350} value={acta.fundamento}
          onChange={evento => onChange({ fundamento: evento.currentTarget.value })} />
      </label>}
      {(esExamen ? EXAMEN : []).map(({ id, nombre, tipo, max }) => {
        const control = { value: acta[id], maxLength: max,
          onChange: (evento: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ [id]: evento.currentTarget.value }) };
        return <label key={id} className={tipo === 'textarea' ? 'documentos-tit-campo-amplio' : undefined}>
          <span>{nombre}</span>
          {tipo === 'textarea' ? <textarea {...control} rows={2} className="ui-campo" /> : <input {...control} type={tipo || 'text'} className="ui-campo" />}
        </label>;
      })}
      {(errorRectoria || !personalRectoria?.length) && <div className="documentos-tit-campo-amplio" role="status">
        {errorRectoria ? <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-[var(--ui-error-texto)]">{errorRectoria} Puedes capturar el visto bueno manualmente.</span>
          <button type="button" className="ui-boton ui-boton-discreto" onClick={reintentarRectoria}>Reintentar consulta</button>
        </div> : personalRectoria === null ? <p className="ui-texto-secundario text-sm">Consultando el personal de Rectoría…</p>
          : <p className="ui-texto-secundario text-sm">No se encontró personal activo con el cargo de Rector. Captura el visto bueno.</p>}
      </div>}
      {personalRectoria && personalRectoria.length > 1 && <label className="documentos-tit-campo-amplio">
        <span>Seleccionar autoridad de Rectoría</span>
        <select className="ui-campo w-full font-normal" value={autoridadElegida?.id || ''} onChange={evento => elegirAutoridad(evento.currentTarget.value)}>
          <option value="">Selecciona a una persona o captura sus datos</option>
          {personalRectoria.map(autoridadRectoria => <option key={autoridadRectoria.id} value={autoridadRectoria.id}>{autoridadRectoria.nombre}</option>)}
        </select>
      </label>}
      <label>
        <span>Persona que da el visto bueno</span>
        <input className="ui-campo" value={acta.autoridad} maxLength={85}
          onChange={evento => onChange({ autoridad: evento.currentTarget.value, cargoAutoridad: acta.cargoAutoridad })} />
      </label>
      <label>
        <span>Cargo de quien da el visto bueno</span>
        <input className="ui-campo" value={acta.cargoAutoridad} maxLength={75}
          onChange={evento => onChange({ autoridad: acta.autoridad, cargoAutoridad: evento.currentTarget.value })} />
      </label>
    </div>
  </section>;
}
