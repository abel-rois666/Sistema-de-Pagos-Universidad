import { useNavigate, useLocation } from 'react-router-dom';
import { useProteccionCaptura } from '../app/ProteccionCaptura';
import { useEffect } from 'react';
import { puedeCobrar } from '../app/capacidades';
import { ArrowLeft, Wallet, ReceiptText, List } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

import RegistrarPago from './RegistrarPago';
import ConsultarRegistros from './ConsultarRegistros';

interface Props {
  onBack: () => void;
  onBackToPlan?: () => void;
  initialAlumnoId?: string;
  initialConceptIndex?: number;
  initialPlanId?: string;
  initialView?: 'registrar' | 'consultar';
  initialSearchTerm?: string;
  onNavigateToPlan?: (alumnoId: string, folioReciboOrigen?: string, planId?: string) => void;
  key?: string;
}

export default function ControlIngresos({ onBack, onBackToPlan, initialAlumnoId, initialConceptIndex, initialPlanId, initialView, initialSearchTerm, onNavigateToPlan }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const solicitarSalida = useProteccionCaptura();
  const rol = useAppStore(s => s.currentUser?.rol);
  const puedeRegistrar = puedeCobrar(rol);
  const resolvedInitialView = initialView || 'registrar';
  const activeTab = !puedeRegistrar || location.pathname.endsWith('/consultar') ? 'consultar' : location.pathname.endsWith('/registrar') ? 'registrar' : resolvedInitialView;
  useEffect(() => {
    if (!puedeRegistrar && location.pathname.endsWith('/registrar')) {
      navigate('/control-ingresos/consultar', { replace: true, state: { ...location.state, view: 'consultar' } });
    }
  }, [puedeRegistrar, location.pathname, navigate]);

  return (
    <div className="w-full min-w-0">
      <div className="max-w-7xl mx-auto">
        <header className="mb-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 md:mb-8 md:flex-row md:items-center md:p-6">
          <div className="flex min-w-0 flex-wrap items-center gap-3 md:gap-4">
            <button type="button" aria-label="Volver al inicio" onClick={() => solicitarSalida(onBack)}
              className="ui-boton ui-boton-discreto -ml-2 shrink-0 !px-2 !text-[var(--ui-secundario)] hover:bg-[var(--ui-suave)]">
              <ArrowLeft size={24} aria-hidden="true" />
            </button>
            <span className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-700 shadow-sm dark:bg-emerald-900/40 dark:text-emerald-400">
              <Wallet size={24} aria-hidden="true" />
            </span>
            <h1 className="text-[22px] leading-tight font-extrabold text-[var(--ui-texto)] md:text-2xl">Control de ingresos</h1>
            {onBackToPlan && (
              <button
                type="button"
                onClick={() => solicitarSalida(onBackToPlan)}
                className="ui-boton ui-boton-discreto"
              >
                <ArrowLeft size={16} aria-hidden="true" /> Volver al plan
              </button>
            )}
          </div>
          <nav aria-label="Operaciones de ingresos" className="flex w-full flex-col gap-2 sm:flex-row md:w-auto">
            {puedeRegistrar && <button
              type="button"
              aria-pressed={activeTab === 'registrar'}
              onClick={() => { if (activeTab !== 'registrar') solicitarSalida(() => { navigate('/control-ingresos/registrar', { state: { ...location.state, view: 'registrar' } }); }); }}
              className={`ui-boton whitespace-nowrap !rounded-xl !px-5 !py-2.5 !font-bold sm:flex-1 md:flex-none ${activeTab === 'registrar'
                ? 'bg-emerald-700 text-white shadow-md hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-800'
                : 'ui-boton-secundario !border-gray-200 !bg-gray-50 hover:!bg-gray-100 dark:!border-gray-700 dark:!bg-gray-800 dark:hover:!bg-gray-700'}`}
            >
              <ReceiptText size={18} aria-hidden="true" /> Registrar pago
            </button>}
            <button
              type="button"
              aria-pressed={activeTab === 'consultar'}
              onClick={() => { if (activeTab !== 'consultar') solicitarSalida(() => { navigate('/control-ingresos/consultar', { state: { ...location.state, view: 'consultar' } }); }); }}
              className={`ui-boton whitespace-nowrap !rounded-xl !px-5 !py-2.5 !font-bold sm:flex-1 md:flex-none ${activeTab === 'consultar'
                ? 'ui-boton-primario shadow-md shadow-blue-200 dark:shadow-blue-900/40'
                : 'ui-boton-secundario !border-gray-200 !bg-gray-50 hover:!bg-gray-100 dark:!border-gray-700 dark:!bg-gray-800 dark:hover:!bg-gray-700'}`}
            >
              <List size={18} aria-hidden="true" /> Consultar registros
            </button>
          </nav>
        </header>
        {!puedeRegistrar && <p className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">Tu perfil permite consultar recibos. La emisión corresponde a Caja, Finanzas o Administración.</p>}

        <div className={`min-w-0 rounded-2xl border border-[var(--ui-borde)] bg-[var(--ui-superficie)] ${activeTab === 'consultar' ? 'min-h-[600px] overflow-hidden' : ''}`}>
          {activeTab === 'registrar' ? (
            <RegistrarPago
              initialAlumnoId={initialAlumnoId}
              initialConceptIndex={initialConceptIndex}
              initialPlanId={initialPlanId}
            />

          ) : (
            <ConsultarRegistros
              initialSearchTerm={initialSearchTerm}
              onNavigateToPlan={onNavigateToPlan}
            />
          )}
        </div>
      </div>
    </div>
  );
}
