import { RotateCcw, RotateCw, Upload } from 'lucide-react';
import { encuadrarFoto, ENCUADRE_INICIAL, MARCO_TITULO, type Encuadre, type FotoCargada } from '../../../titulacion/documentos/fotografia';

const CONTROLES: { campo: keyof Encuadre; etiqueta: string; min: number; max: number; paso: number }[] = [
  { campo: 'aumento', etiqueta: 'Zoom', min: 1, max: 3, paso: 0.01 },
  { campo: 'horizontal', etiqueta: 'Posición horizontal', min: 0, max: 100, paso: 1 },
  { campo: 'vertical', etiqueta: 'Posición vertical', min: 0, max: 100, paso: 1 },
];

export default function FotoDocumento({ foto, marco, encuadre, onFoto, onQuitar, onEncuadre, error, cargando }: {
  foto: FotoCargada | null;
  marco: typeof MARCO_TITULO;
  encuadre: Encuadre;
  onFoto: (archivo: File) => void;
  onQuitar: () => void;
  onEncuadre: (encuadre: Encuadre) => void;
  error: string;
  cargando: boolean;
}) {
  const recorte = foto && encuadrarFoto(foto.imagen.naturalWidth, foto.imagen.naturalHeight, marco, encuadre);
  const girar = (grados: number) => onEncuadre({ ...encuadre, rotacion: (encuadre.rotacion + grados + 540) % 360 - 180 });
  return <section id="documentos-tit-foto" tabIndex={-1} className="documentos-tit-panel documentos-tit-destino">
    <h2 className="ui-seccion">Fotografía</h2>
    <p className="ui-texto-secundario text-sm">{marco === MARCO_TITULO
      ? 'Formato JPG o PNG. El marco del título mide 6 × 9 cm.'
      : 'Puedes usar la misma foto del título. El acta tiene su propio encuadre.'}</p>
    <div className="flex flex-wrap items-center gap-2">
      <label className="ui-boton ui-boton-secundario documentos-tit-archivo">
        <Upload size={16} aria-hidden="true" />
        {cargando ? 'Abriendo fotografía…' : foto ? 'Cambiar fotografía' : 'Adjuntar fotografía'}
        <input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={cargando}
          onChange={evento => {
            const archivo = evento.currentTarget.files?.[0];
            evento.currentTarget.value = '';
            if (archivo) onFoto(archivo);
          }} />
      </label>
      {foto && <button type="button" className="ui-boton ui-boton-discreto" onClick={onQuitar}>Quitar foto</button>}
    </div>
    {error && <p className="text-[var(--ui-error-texto)] text-sm" role="alert">{error}</p>}
    {foto && recorte && <div className="documentos-tit-recorte">
      <div className="documentos-tit-marco" style={{ aspectRatio: marco.ancho + ' / ' + marco.alto }}>
        <img src={foto.url} alt="Encuadre de la fotografía del documento" className="absolute max-w-none"
          style={{ width: foto.imagen.naturalWidth * recorte.escala / marco.ancho * 100 + '%',
            height: foto.imagen.naturalHeight * recorte.escala / marco.alto * 100 + '%',
            left: recorte.centroX / marco.ancho * 100 + '%', top: recorte.centroY / marco.alto * 100 + '%',
            transform: `translate(-50%, -50%) rotate(${recorte.angulo}rad)` }} />
      </div>
      <div className="min-w-0 space-y-2">
        <p className="ui-texto-secundario break-all text-xs">{foto.nombre}</p>
        {CONTROLES.map(({ campo, etiqueta, min, max, paso }) => <label key={campo} className="block text-sm font-semibold">
          <span>{etiqueta}</span>
          <input className="block min-h-8 w-full accent-[var(--ui-accion)]" type="range" min={min} max={max} step={paso} value={encuadre[campo]}
            onChange={evento => onEncuadre({ ...encuadre, [campo]: Number(evento.currentTarget.value) })} />
        </label>)}
        {marco === MARCO_TITULO && <div className="space-y-1">
          <label className="block text-sm font-semibold">
            <span className="flex flex-wrap items-baseline justify-between gap-x-2">
              Rotación <span className="ui-texto-secundario tabular-nums" aria-hidden="true">{encuadre.rotacion}°</span>
            </span>
            <input className="block min-h-8 w-full accent-[var(--ui-accion)]" type="range" min={-180} max={180}
              step={1} value={encuadre.rotacion} aria-valuetext={`${encuadre.rotacion} grados`}
              onChange={evento => onEncuadre({ ...encuadre, rotacion: Number(evento.currentTarget.value) })} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="ui-boton ui-boton-secundario" onClick={() => girar(-90)}>
              <RotateCcw size={15} aria-hidden="true" /> 90° a la izquierda
            </button>
            <button type="button" className="ui-boton ui-boton-secundario" onClick={() => girar(90)}>
              <RotateCw size={15} aria-hidden="true" /> 90° a la derecha
            </button>
          </div>
        </div>}
        <button type="button" className="ui-boton ui-boton-discreto" onClick={() => onEncuadre(ENCUADRE_INICIAL)}>
          <RotateCcw size={15} aria-hidden="true" /> Restablecer encuadre
        </button>
      </div>
    </div>}
  </section>;
}
