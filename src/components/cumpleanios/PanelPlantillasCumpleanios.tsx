import { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Save } from 'lucide-react';
import { CampoConAyuda } from '../ui/AyudaContextual';
import { validarPlantillaMensaje } from '../../cumpleanios/plantillas';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import type { PlantillaCumpleanios } from '../../cumpleanios/types';

interface Props {
  plantillas: PlantillaCumpleanios[];
  esAdmin: boolean;
  esComunicacion: boolean;
  onActualizado: () => void;
}

export default function PanelPlantillasCumpleanios({ plantillas, esAdmin, esComunicacion, onActualizado }: Props) {
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [notaDiseno, setNotaDiseno] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const seleccionar = (p: PlantillaCumpleanios) => {
    setEditandoId(p.id);
    setNombre(p.nombre);
    setWhatsapp(p.cuerpo_whatsapp);
    setTelegram(p.cuerpo_telegram);
    setNotaDiseno(p.nota_diseno);
    setError('');
  };

  const guardar = async (p: PlantillaCumpleanios) => {
    setError('');
    if (esAdmin) {
      const errWa = validarPlantillaMensaje(whatsapp);
      if (errWa) { setError(errWa); return; }
      if (telegram.trim()) {
        const errTg = validarPlantillaMensaje(telegram, 5, 1500);
        if (errTg) { setError(errTg); return; }
      }
    }
    setGuardando(true);
    const res = await cumpleaniosService.guardarPlantilla({
      id: p.id,
      perfil: p.perfil,
      nombre: nombre.trim() || p.nombre,
      cuerpo_whatsapp: esAdmin ? whatsapp : '',
      cuerpo_telegram: esAdmin ? telegram : '',
      nota_diseno: notaDiseno,
      activa: p.activa,
      predeterminada: p.predeterminada,
    });
    setGuardando(false);
    if (res.error) { setError(res.error); return; }
    toast.success('Plantilla actualizada.');
    setEditandoId(null);
    onActualizado();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ui-texto-secundario)]">
        {esComunicacion
          ? 'Como Staff de Comunicación puedes consultar y actualizar las notas de diseño de cada perfil.'
          : 'Variables permitidas: {nombre}, {subtitulo}, {clave} y {fecha}.'}
      </p>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4">
        {plantillas.map(p => {
          const abierta = editandoId === p.id;
          return (
            <section key={p.id} className="cumple-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[var(--ui-texto)]">{p.nombre}</h3>
                  <span className="text-xs text-[var(--ui-texto-secundario)]">
                    Perfil: {p.perfil} {p.predeterminada ? '· Predeterminada' : ''}
                  </span>
                </div>
                {(esAdmin || esComunicacion) && !abierta && (
                  <button type="button" onClick={() => seleccionar(p)} className="ui-boton ui-boton-secundario !min-h-[38px] !text-xs">
                    Editar
                  </button>
                )}
              </div>

              {abierta ? (
                <div className="space-y-3 pt-2 border-t border-[var(--ui-borde)]">
                  {esAdmin && (
                    <>
                      <CampoConAyuda etiqueta="Nombre de la plantilla" ayuda="Identificador breve visible en la selección.">
                        <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} className="cumple-control" />
                      </CampoConAyuda>
                      <CampoConAyuda etiqueta="Mensaje para WhatsApp" ayuda="Usa {nombre}, {subtitulo}, {clave} o {fecha}.">
                        <textarea rows={3} value={whatsapp} onChange={e => setWhatsapp(e.target.value)} className="cumple-control !h-auto py-2" />
                      </CampoConAyuda>
                      <CampoConAyuda etiqueta="Texto breve para Telegram" ayuda="Resumen opcional usado por las alertas del bot.">
                        <textarea rows={2} value={telegram} onChange={e => setTelegram(e.target.value)} className="cumple-control !h-auto py-2" />
                      </CampoConAyuda>
                    </>
                  )}
                  <CampoConAyuda etiqueta="Lineamientos de diseño" ayuda="Indicaciones visuales para el equipo de Comunicación.">
                    <textarea rows={2} value={notaDiseno} onChange={e => setNotaDiseno(e.target.value)} className="cumple-control !h-auto py-2" />
                  </CampoConAyuda>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setEditandoId(null)} className="ui-boton ui-boton-secundario">Cancelar</button>
                    <button type="button" disabled={guardando} onClick={() => guardar(p)} className="ui-boton ui-boton-primario">
                      {guardando ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}
                      Guardar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-sm text-[var(--ui-texto-secundario)]">
                  {!esComunicacion && p.cuerpo_whatsapp && (
                    <p><strong className="text-[var(--ui-texto)]">WhatsApp:</strong> {p.cuerpo_whatsapp}</p>
                  )}
                  <p><strong className="text-[var(--ui-texto)]">Nota de diseño:</strong> {p.nota_diseno || 'Sin nota registrada.'}</p>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
