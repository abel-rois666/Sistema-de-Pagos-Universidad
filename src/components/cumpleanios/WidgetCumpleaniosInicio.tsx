import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Cake } from 'lucide-react';
import { cumpleaniosService } from '../../services/cumpleaniosService';
import type { ResumenInicioCumpleanios } from '../../cumpleanios/types';
import { ROLES_CUMPLEANIOS } from '../../app/capacidades';
import './cumpleanios.css';

interface Props {
  rol?: string | null;
}

export default function WidgetCumpleaniosInicio({ rol }: Props) {
  const autorizado = Boolean(rol && (ROLES_CUMPLEANIOS as readonly string[]).includes(rol));
  const [resumen, setResumen] = useState<ResumenInicioCumpleanios | null>(null);

  useEffect(() => {
    if (!autorizado) return;
    let vigente = true;
    void cumpleaniosService.resumenInicio().then(res => {
      if (vigente && res.data) setResumen(res.data);
    });
    return () => { vigente = false; };
  }, [autorizado]);

  if (!autorizado || !resumen) return null;

  return (
    <aside className="cumple-widget-inicio" aria-label="Resumen de cumpleaños">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 shrink-0">
          <Cake size={20} aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-sm font-bold text-[var(--ui-texto)]">Cumpleaños de la comunidad</h3>
          <div className="cumple-widget-metricas mt-0.5">
            <span className="cumple-widget-dato"><strong>{resumen.hoy}</strong> hoy</span>
            <span className="cumple-widget-dato"><strong>{resumen.proximos_7}</strong> en 7 días</span>
            <span className="cumple-widget-dato"><strong>{resumen.sin_diseno_7}</strong> sin diseño</span>
          </div>
        </div>
      </div>
      <Link to="/cumpleanios" className="ui-boton ui-boton-secundario shrink-0">
        Ver cumpleaños <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </aside>
  );
}
