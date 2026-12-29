import { useEffect, useState } from 'react';
import { Cloud, Loader2, RefreshCw } from 'lucide-react';
import { estadoDrive, iniciarConexionDrive } from '../../comunicados/driveService';

export default function PanelDriveInstitucional() {
  const [cargando, setCargando] = useState(true);
  const [conectando, setConectando] = useState(false);
  const [correo, setCorreo] = useState<string | null>(null);
  const [error, setError] = useState('');

  const consultar = async () => {
    setCargando(true);
    setError('');
    try {
      const res = await estadoDrive('');
      setCorreo(res.conexion?.correo || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo verificar la conexión de Google Drive.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    void consultar();
  }, []);

  const conectar = async () => {
    setConectando(true);
    setError('');
    try {
      const url = await iniciarConexionDrive();
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar la autorización de Google Drive.');
      setConectando(false);
    }
  };

  return (
    <div className="pt-6 border-t border-gray-200 dark:border-gray-800">
      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2 flex items-center gap-2">
        <Cloud size={20} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
        Cuenta institucional de Google Drive
      </h3>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        Esta única cuenta operativa resguarda los documentos de <strong>Control Escolar → Comunicados</strong> y los diseños de <strong>Comunidad Universitaria → Cumpleaños</strong> en carpetas raíz independientes.
      </p>

      {error && (
        <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-4">
        <div className="text-sm">
          {cargando ? (
            <span className="inline-flex items-center gap-2 text-gray-600 dark:text-gray-300">
              <Loader2 size={15} className="animate-spin" aria-hidden="true" /> Verificando conexión…
            </span>
          ) : correo ? (
            <div>
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">Conectada</p>
              <p className="font-mono text-xs text-gray-700 dark:text-gray-300">{correo}</p>
            </div>
          ) : (
            <div>
              <p className="font-semibold text-amber-700 dark:text-amber-300">Desconectada</p>
              <p className="text-xs text-gray-600 dark:text-gray-400">Autoriza la cuenta operativa para habilitar subidas y descargas.</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={cargando || conectando}
            onClick={() => void consultar()}
            className="ui-boton ui-boton-secundario !min-h-[38px] !text-xs"
          >
            <RefreshCw size={14} aria-hidden="true" /> Actualizar estado
          </button>
          <button
            type="button"
            disabled={conectando}
            onClick={() => void conectar()}
            className="ui-boton ui-boton-primario !min-h-[38px] !text-xs"
          >
            {conectando ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Cloud size={14} aria-hidden="true" />}
            {correo ? 'Reconectar Google Drive' : 'Conectar Google Drive'}
          </button>
        </div>
      </div>
    </div>
  );
}
