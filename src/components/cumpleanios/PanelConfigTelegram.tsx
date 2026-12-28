import { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Plus, Send, Trash2 } from 'lucide-react';
import { CampoConAyuda } from '../ui/AyudaContextual';
import ModalConfirmacion from '../ui/ModalConfirmacion';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import { ALCANCES_TELEGRAM, ETIQUETAS_ALCANCE_TELEGRAM } from '../../cumpleanios/telegram';
import type { AlcanceTelegram, ConfiguracionCumpleanios, DestinoTelegramCumpleanios, Regla29Feb } from '../../cumpleanios/types';

interface Props {
  configuracion: ConfiguracionCumpleanios;
  destinos: DestinoTelegramCumpleanios[];
  onActualizado: () => void;
}

export default function PanelConfigTelegram({ configuracion, destinos, onActualizado }: Props) {
  const [regla29, setRegla29] = useState<Regla29Feb>(configuracion.regla_29_feb);
  const [diasDiseno, setDiasDiseno] = useState(configuracion.dias_anticipacion_diseno);
  const [diasSemana, setDiasSemana] = useState(configuracion.dias_anticipacion_semana);
  const [activoTg, setActivoTg] = useState(configuracion.activo_alertas_telegram);
  const [guardandoCfg, setGuardandoCfg] = useState(false);

  const [nombre, setNombre] = useState('');
  const [chatId, setChatId] = useState('');
  const [alcance, setAlcance] = useState<AlcanceTelegram>('ADMIN');
  const [permiteConfirmar, setPermiteConfirmar] = useState(true);
  const [diario, setDiario] = useState(true);
  const [semanal, setSemanal] = useState(true);
  const [pendientes, setPendientes] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [probandoId, setProbandoId] = useState<string | null>(null);
  const [eliminarId, setEliminarId] = useState<string | null>(null);

  const guardarConfig = async () => {
    setGuardandoCfg(true);
    const res = await cumpleaniosService.guardarConfiguracion({
      regla_29_feb: regla29,
      dias_anticipacion_diseno: Number(diasDiseno),
      dias_anticipacion_semana: Number(diasSemana),
      hora_envio_local: configuracion.hora_envio_local,
      activo_alertas_telegram: activoTg,
    });
    setGuardandoCfg(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success('Configuración guardada.');
    onActualizado();
  };

  const agregarDestino = async () => {
    if (!nombre.trim() || !chatId.trim()) {
      toast.error('Captura el nombre y el Chat ID de Telegram.');
      return;
    }
    setAgregando(true);
    const res = await cumpleaniosService.gestionarDestinoTelegram({
      accion: 'GUARDAR',
      nombre: nombre.trim(),
      chat_id: chatId.trim(),
      alcance,
      activo: true,
      permite_confirmar_envio: alcance === 'COMUNICACION' ? false : permiteConfirmar,
      recibe_diario: diario,
      recibe_semanal: semanal,
      recibe_pendientes_diseno: pendientes,
    });
    setAgregando(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success('Destino de Telegram registrado.');
    setNombre('');
    setChatId('');
    onActualizado();
  };

  const probarDestino = async (id: string) => {
    setProbandoId(id);
    const res = await cumpleaniosService.probarTelegram(id);
    setProbandoId(null);
    if (res.error) toast.error(res.error);
    else toast.success('Mensaje de prueba enviado.');
  };

  const confirmarEliminar = async () => {
    if (!eliminarId) return;
    const res = await cumpleaniosService.gestionarDestinoTelegram({ accion: 'ELIMINAR', id: eliminarId });
    setEliminarId(null);
    if (res.error) toast.error(res.error);
    else { toast.success('Destino eliminado.'); onActualizado(); }
  };

  return (
    <div className="space-y-6">
      <section className="cumple-panel space-y-4">
        <h3 className="text-base font-bold text-[var(--ui-texto)]">Reglas generales y alertas programadas</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <CampoConAyuda etiqueta="Regla 29 de febrero" ayuda="Define qué día celebrar en años no bisiestos.">
            <select value={regla29} onChange={e => setRegla29(e.target.value as Regla29Feb)} className="cumple-control">
              <option value="28_FEB">28 de febrero</option>
              <option value="1_MAR">1 de marzo</option>
            </select>
          </CampoConAyuda>
          <CampoConAyuda etiqueta="Anticipación de diseños (días)" ayuda="Ventana para alertar cumpleaños sin diseño anual.">
            <input type="number" min={1} max={60} value={diasDiseno} onChange={e => setDiasDiseno(Number(e.target.value))} className="cumple-control" />
          </CampoConAyuda>
          <CampoConAyuda etiqueta="Horizonte semanal (días)" ayuda="Días hacia adelante incluidos en el resumen semanal.">
            <input type="number" min={3} max={31} value={diasSemana} onChange={e => setDiasSemana(Number(e.target.value))} className="cumple-control" />
          </CampoConAyuda>
        </div>

        <label className="cumple-check-label">
          <input type="checkbox" checked={activoTg} onChange={e => setActivoTg(e.target.checked)} />
          <span>Activar envío automático de alertas por Telegram (cron 08:00 CDMX)</span>
        </label>

        <div>
          <button type="button" disabled={guardandoCfg} onClick={guardarConfig} className="ui-boton ui-boton-primario">
            {guardandoCfg && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            Guardar reglas
          </button>
        </div>
      </section>

      <section className="cumple-panel space-y-4">
        <h3 className="text-base font-bold text-[var(--ui-texto)]">Grupos y chats autorizados de Telegram</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <CampoConAyuda etiqueta="Nombre del grupo o chat" ayuda="Referencia legible para identificar el destino.">
            <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej. Equipo Comunicación" className="cumple-control" />
          </CampoConAyuda>
          <CampoConAyuda etiqueta="Chat ID" ayuda="Identificador numérico del chat o grupo (los supergrupos inician con -100).">
            <input type="text" value={chatId} onChange={e => setChatId(e.target.value)} placeholder="-1001234567890" className="cumple-control" />
          </CampoConAyuda>
          <CampoConAyuda etiqueta="Alcance de información" ayuda="Los grupos de Comunicación jamás reciben teléfonos, enlaces wa.me ni botón de envío.">
            <select
              value={alcance}
              onChange={e => {
                const v = e.target.value as AlcanceTelegram;
                setAlcance(v);
                if (v === 'COMUNICACION') setPermiteConfirmar(false);
              }}
              className="cumple-control"
            >
              {ALCANCES_TELEGRAM.map(codigo => (
                <option key={codigo} value={codigo}>{ETIQUETAS_ALCANCE_TELEGRAM[codigo]}</option>
              ))}
            </select>
          </CampoConAyuda>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <label className="cumple-check-label"><input type="checkbox" checked={diario} onChange={e => setDiario(e.target.checked)} /><span>Diario</span></label>
          <label className="cumple-check-label"><input type="checkbox" checked={semanal} onChange={e => setSemanal(e.target.checked)} /><span>Semanal</span></label>
          <label className="cumple-check-label"><input type="checkbox" checked={pendientes} onChange={e => setPendientes(e.target.checked)} /><span>Diseños pendientes</span></label>
          <label className="cumple-check-label">
            <input
              type="checkbox"
              checked={alcance === 'COMUNICACION' ? false : permiteConfirmar}
              disabled={alcance === 'COMUNICACION'}
              onChange={e => setPermiteConfirmar(e.target.checked)}
            />
            <span>Permitir confirmar envíos (botón ✅)</span>
          </label>
        </div>

        <button type="button" disabled={agregando} onClick={agregarDestino} className="ui-boton ui-boton-secundario">
          {agregando ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
          Agregar destino
        </button>

        {destinos.length === 0 ? (
          <p className="text-sm text-[var(--ui-texto-secundario)]">Aún no hay chats autorizados.</p>
        ) : (
          <div className="space-y-2 pt-2">
            {destinos.map(d => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-borde)] p-3 text-sm">
                <div>
                  <p className="font-semibold text-[var(--ui-texto)]">{d.nombre} <span className="font-mono text-xs text-[var(--ui-texto-secundario)]">({d.chat_id})</span></p>
                  <p className="text-xs text-[var(--ui-texto-secundario)]">
                    Alcance: {ETIQUETAS_ALCANCE_TELEGRAM[d.alcance] ?? d.alcance} · {d.recibe_diario ? 'Diario ' : ''}{d.recibe_semanal ? 'Semanal ' : ''}{d.recibe_pendientes_diseno ? 'Pendientes ' : ''}
                    {d.permite_confirmar_envio ? '· Confirmación activa' : '· Solo lectura'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={probandoId === d.id} onClick={() => probarDestino(d.id)} className="ui-boton ui-boton-secundario !min-h-[36px] !text-xs">
                    {probandoId === d.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
                    Probar
                  </button>
                  <button type="button" onClick={() => setEliminarId(d.id)} aria-label={`Eliminar ${d.nombre}`} className="ui-boton ui-boton-secundario !min-h-[36px] !px-2.5 text-red-700 dark:text-red-300">
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ModalConfirmacion
        isOpen={Boolean(eliminarId)}
        title="Eliminar destino de Telegram"
        message="Este chat dejará de recibir alertas y no podrá ejecutar comandos del bot."
        confirmText="Eliminar"
        type="danger"
        onCancel={() => setEliminarId(null)}
        onConfirm={confirmarEliminar}
      />
    </div>
  );
}
