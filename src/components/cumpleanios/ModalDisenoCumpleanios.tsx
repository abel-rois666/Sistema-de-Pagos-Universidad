import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, ExternalLink, Link2, Link2Off, Loader2, Trash2, Upload, X } from 'lucide-react';
import { CampoConAyuda } from '../ui/AyudaContextual';
import ModalConfirmacion from '../ui/ModalConfirmacion';
import { useProteccionCaptura } from '../../app/ProteccionCaptura';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import { tieneVistaPreviaDiseno } from '../../cumpleanios/telegram';
import type { RegistroCumpleanios } from '../../cumpleanios/types';

interface Props {
  registro: RegistroCumpleanios;
  puedeEditar: boolean;
  onCerrar: () => void;
  onActualizado: () => void;
}

function leerComoBase64(archivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result || ''));
    lector.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    lector.readAsDataURL(archivo);
  });
}

export default function ModalDisenoCumpleanios({ registro, puedeEditar, onCerrar, onActualizado }: Props) {
  const [urlPreview, setUrlPreview] = useState<string | null>(null);
  const [cargandoPreview, setCargandoPreview] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [error, setError] = useState('');
  const [entregado, setEntregado] = useState(Boolean(registro.entregado_anual));
  const [notas, setNotas] = useState(registro.diseno?.notas || '');
  const [enlacePublicoActivo, setEnlacePublicoActivo] = useState(Boolean(registro.diseno?.enlace_publico_activo));

  useEffect(() => {
    setEnlacePublicoActivo(Boolean(registro.diseno?.enlace_publico_activo));
  }, [registro.diseno?.enlace_publico_activo]);

  const sucio = entregado !== Boolean(registro.entregado_anual)
    || notas !== (registro.diseno?.notas || '');
  const solicitarSalida = useProteccionCaptura(sucio, procesando);

  useEffect(() => {
    if (!tieneVistaPreviaDiseno(registro.diseno)) return;
    let vigente = true;
    setCargandoPreview(true);
    void cumpleaniosService.invocarDrive<{ url: string }>({
      action: 'obtener_imagen_firmada',
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
    }).then(res => {
      if (!vigente) return;
      if (res.data?.url) setUrlPreview(res.data.url);
    }).finally(() => {
      if (vigente) setCargandoPreview(false);
    });
    return () => { vigente = false; };
  }, [
    registro.persona_origen,
    registro.persona_id,
    registro.anio,
    registro.diseno?.drive_file_id,
    registro.diseno?.storage_path,
  ]);

  const alSubirArchivo = async (evento: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!archivo) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(archivo.type)) {
      setError('Selecciona una imagen PNG, JPEG o WebP.');
      return;
    }
    if (archivo.size > 6 * 1024 * 1024) {
      setError('La imagen debe pesar máximo 6 MB.');
      return;
    }
    setProcesando(true);
    setError('');
    try {
      const base64 = await leerComoBase64(archivo);
      const res = await cumpleaniosService.invocarDrive({
        action: 'subir_diseno',
        persona_origen: registro.persona_origen,
        persona_id: registro.persona_id,
        anio: registro.anio,
        mes: registro.mes_celebracion || new Date().getMonth() + 1,
        nombre_archivo: archivo.name,
        archivo_base64: base64,
        entregado_anual: true,
        notas,
      });
      if (res.error) throw new Error(res.error);
      toast.success(registro.diseno ? 'Diseño reemplazado correctamente.' : 'Diseño guardado correctamente.');
      onActualizado();
      onCerrar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el diseño.');
    } finally {
      setProcesando(false);
    }
  };

  const alternarEnlacePublico = async () => {
    const accion = enlacePublicoActivo ? 'revocar_enlace' : 'habilitar_enlace';
    setProcesando(true);
    setError('');
    const res = await cumpleaniosService.invocarDrive<{
      ok: boolean;
      diseno?: { enlace_publico_activo?: boolean };
    }>({
      action: accion,
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
    });
    setProcesando(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setEnlacePublicoActivo(
      typeof res.data?.diseno?.enlace_publico_activo === 'boolean'
        ? res.data.diseno.enlace_publico_activo
        : accion === 'habilitar_enlace',
    );
    toast.success(accion === 'habilitar_enlace' ? 'Enlace público habilitado.' : 'Enlace público revocado.');
    onActualizado();
  };

  const eliminarDiseno = async () => {
    setProcesando(true);
    setError('');
    const res = await cumpleaniosService.invocarDrive<{ ok: boolean; enviado_a_papelera_drive?: boolean }>({
      action: 'eliminar_diseno',
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
    });
    setProcesando(false);
    setConfirmarEliminar(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    toast.success(
      res.data?.enviado_a_papelera_drive
        ? 'Diseño eliminado y archivo enviado a la papelera de Google Drive.'
        : 'Diseño desvinculado del registro anual.',
    );
    onActualizado();
    onCerrar();
  };

  const guardarCheck = async () => {
    setProcesando(true);
    setError('');
    const res = await cumpleaniosService.invocarDrive({
      action: 'marcar_check_entregado',
      persona_origen: registro.persona_origen,
      persona_id: registro.persona_id,
      anio: registro.anio,
      entregado_anual: entregado,
      notas,
    });
    setProcesando(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    toast.success('Estado anual del diseño actualizado.');
    onActualizado();
    onCerrar();
  };

  return (
    <div className="cumple-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="titulo-modal-diseno">
      <div className="cumple-modal">
        <div className="cumple-modal-head">
          <div>
            <h2 id="titulo-modal-diseno" className="text-lg font-bold text-[var(--ui-texto)]">
              Diseño anual {registro.anio}
            </h2>
            <p className="text-sm text-[var(--ui-texto-secundario)]">
              {registro.nombre_completo} · {registro.subtitulo}
            </p>
          </div>
          <button
            type="button"
            onClick={() => solicitarSalida(onCerrar)}
            aria-label="Cerrar"
            className="ui-boton ui-boton-discreto !p-2"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="cumple-modal-body">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          {/* Vista previa */}
          <div className="rounded-2xl border border-[var(--ui-borde)] bg-slate-50/70 dark:bg-slate-900/40 p-4 flex flex-col items-center justify-center min-h-[180px]">
            {cargandoPreview ? (
              <Loader2 size={24} className="animate-spin text-[var(--ui-texto-secundario)]" aria-hidden="true" />
            ) : urlPreview ? (
              <img
                src={urlPreview}
                alt={`Diseño de cumpleaños de ${registro.nombre_completo}`}
                className="max-h-72 rounded-xl object-contain"
              />
            ) : (
              <p className="text-sm text-[var(--ui-texto-secundario)]">
                Aún no hay vista previa almacenada para {registro.anio}.
              </p>
            )}
          </div>

          {registro.diseno?.drive_url_archivo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ui-borde)] p-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-[var(--ui-texto)]">Archivo en Google Drive</p>
                <p className="truncate text-xs text-[var(--ui-texto-secundario)]">
                  {registro.diseno.nombre_archivo || registro.diseno.drive_url_archivo}
                </p>
                <p className={`mt-0.5 text-xs font-medium ${enlacePublicoActivo ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--ui-texto-secundario)]'}`}>
                  {enlacePublicoActivo ? 'Enlace público activo' : 'Solo acceso privado'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={registro.diseno.drive_url_archivo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-boton ui-boton-secundario !min-h-[36px] !text-xs"
                >
                  <ExternalLink size={14} aria-hidden="true" /> Abrir
                </a>
                {puedeEditar && registro.diseno.drive_file_id && (
                  <button
                    type="button"
                    disabled={procesando}
                    onClick={alternarEnlacePublico}
                    className="ui-boton ui-boton-secundario !min-h-[36px] !text-xs"
                  >
                    {enlacePublicoActivo
                      ? <><Link2Off size={14} aria-hidden="true" /> Revocar enlace</>
                      : <><Link2 size={14} aria-hidden="true" /> Habilitar enlace público</>}
                  </button>
                )}
              </div>
            </div>
          )}

          {puedeEditar && (
            <>
              <div className="flex flex-col gap-2">
                <label className="ui-boton ui-boton-primario cursor-pointer justify-center">
                  {procesando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
                  {registro.diseno ? 'Reemplazar imagen (PNG, JPEG o WebP · máx. 6 MB)' : 'Subir imagen (PNG, JPEG o WebP · máx. 6 MB)'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={procesando}
                    onChange={alSubirArchivo}
                    className="sr-only"
                  />
                </label>
                <p className="text-xs text-[var(--ui-texto-secundario)]">
                  Se guarda únicamente en Google Drive (Comunidad Universitaria - Cumpleaños / {registro.anio}) sin ocupar Supabase Storage.
                  {registro.diseno ? ' Al subir una nueva versión, el archivo anterior se envía a la papelera de Drive.' : ''}
                </p>
              </div>

              <label className="cumple-check-label pt-1">
                <input
                  type="checkbox"
                  checked={entregado}
                  onChange={e => setEntregado(e.target.checked)}
                />
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>Diseño anual entregado ({registro.anio})</span>
              </label>

              <CampoConAyuda
                etiqueta="Notas del diseño (opcional)"
                ayuda="Anota observaciones internas de diseño o versión. No se envía al cumpleañero."
              >
                <textarea
                  rows={2}
                  value={notas}
                  onChange={e => setNotas(e.target.value)}
                  placeholder="Ej. Versión corregida con nombre completo."
                  className="cumple-control !h-auto py-2"
                />
              </CampoConAyuda>
            </>
          )}
        </div>

        <div className="cumple-modal-foot justify-between">
          <div>
            {puedeEditar && registro.diseno && (
              <button
                type="button"
                disabled={procesando}
                onClick={() => setConfirmarEliminar(true)}
                className="ui-boton ui-boton-secundario text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60"
              >
                <Trash2 size={15} aria-hidden="true" />
                Eliminar diseño
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => solicitarSalida(onCerrar)}
              disabled={procesando}
              className="ui-boton ui-boton-secundario"
            >
              Cerrar
            </button>
            {puedeEditar && (
              <button
                type="button"
                onClick={guardarCheck}
                disabled={procesando}
                className="ui-boton ui-boton-primario"
              >
                {procesando && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
                Guardar estado
              </button>
            )}
          </div>
        </div>
      </div>

      <ModalConfirmacion
        isOpen={confirmarEliminar}
        title="Eliminar diseño anual"
        message={
          registro.diseno?.origen_diseno === 'SUBIDA_DIRECTA'
            ? `Se revocará cualquier enlace público y el archivo de ${registro.nombre_completo} (${registro.anio}) se enviará a la papelera de Google Drive (recuperable por 30 días). El estado anual quedará como pendiente.`
            : `Se desvinculará este archivo del registro anual de ${registro.nombre_completo} (${registro.anio}) y el estado quedará como pendiente. El archivo original en Drive no se eliminará.`
        }
        confirmText="Eliminar diseño"
        type="danger"
        busy={procesando}
        onCancel={() => setConfirmarEliminar(false)}
        onConfirm={eliminarDiseno}
      />
    </div>
  );
}
