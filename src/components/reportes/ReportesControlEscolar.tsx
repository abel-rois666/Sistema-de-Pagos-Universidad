import { useSearchParams } from 'react-router-dom';
import React, { lazy, Suspense } from 'react';
import '../../app/paletaDashboard.css';
import './dashboardReportes.css';
import { 
  FileText, 
  GraduationCap
} from 'lucide-react';
import { ReporteListadoGeneral } from './ReporteListadoGeneral';
import { ReporteEgresados } from './ReporteEgresados';
import { WizardBoletas } from './WizardBoletas';
import {Navigate} from 'react-router-dom';

const DocumentosTitulacion = lazy(() => import('./documentosTitulacion/DocumentosTitulacion'));
const DocumentosAcademicos = lazy(() => import('./documentosAcademicos/DocumentosAcademicos'));
type ReportView = 'dashboard' | 'general' | 'egresados' | 'boletas' | 'documentos-academicos' | 'documentos-titulacion' | 'asociar-certificaciones';

export const ReportesControlEscolar: React.FC = () => {
  const [parametros, setParametros] = useSearchParams();
  const vista = parametros.get('vista');
  const currentView: ReportView = ['general', 'egresados', 'boletas', 'documentos-academicos', 'documentos-titulacion', 'asociar-certificaciones'].includes(vista || '') ? vista as ReportView : 'dashboard';
  const setCurrentView = (vista: ReportView) => setParametros(vista === 'dashboard' ? {} : { vista });
  if(currentView==='asociar-certificaciones')return <Navigate to="/herramientas-escolares/certificaciones" replace/>;

  if (currentView === 'general') {
    return <ReporteListadoGeneral onBack={() => setCurrentView('dashboard')} />;
  }

  if (currentView === 'egresados') {
    return <ReporteEgresados onBack={() => setCurrentView('dashboard')} />;
  }

  if (currentView === 'boletas') {
    return <WizardBoletas onBack={() => setCurrentView('dashboard')} />;
  }
  if (currentView === 'documentos-academicos') {
    return <Suspense fallback={<p className="p-6" role="status">Abriendo documentos académicos…</p>}>
      <DocumentosAcademicos onVolver={() => setCurrentView('dashboard')} />
    </Suspense>;
  }
  if (currentView === 'documentos-titulacion') {
    return <Suspense fallback={<p className="p-6" role="status">Abriendo documentos de titulación…</p>}>
      <DocumentosTitulacion onVolver={() => setCurrentView('dashboard')} />
    </Suspense>;
  }

  return (
    <div className="paleta-dashboard tablero-reportes flex flex-col h-full p-6 rounded-2xl">
      <div className="reportes-encabezado flex items-center gap-3 mb-8">
        <div className="reportes-icono p-3 rounded-xl">
          <FileText className="text-blue-600 dark:text-blue-400" size={28} />
        </div>
        <div>
          <h2 className="ui-titulo text-[var(--ui-texto)]">Reportes escolares</h2>
          <p className="text-gray-500 dark:text-gray-400">Selecciona el reporte que deseas visualizar</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Tarjeta Listado General */}
        <button 
          onClick={() => setCurrentView('general')}
          className="reportes-tarjeta flex flex-col text-left p-6 rounded-2xl group"
        >
          <div className="reportes-icono p-4 rounded-xl mb-4 self-start">
            <FileText className="text-blue-600 dark:text-blue-400" size={32} />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Listado general de alumnos</h3>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            Filtra y exporta el padrón general de alumnos por ciclo escolar, licenciatura, turno y tipo de plan académico.
          </p>
        </button>

        {/* Tarjeta Egresados */}
        <button 
          onClick={() => setCurrentView('egresados')}
          className="reportes-tarjeta flex flex-col text-left p-6 rounded-2xl group"
        >
          <div className="reportes-icono p-4 rounded-xl mb-4 self-start">
            <GraduationCap className="text-purple-600 dark:text-purple-400" size={32} />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Reporte de egresados</h3>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            Segmenta y analiza a los egresados agrupados por su ciclo escolar de egreso, diferenciando entre alumnos titulados y no titulados.
          </p>
        </button>

        {/* Tarjeta Boletas */}
        <button 
          onClick={() => setCurrentView('boletas')}
          className="reportes-tarjeta flex flex-col text-left p-6 rounded-2xl group"
        >
          <div className="reportes-icono p-4 rounded-xl mb-4 self-start">
            <FileText className="text-emerald-600 dark:text-emerald-400" size={32} />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Generador de boletas</h3>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            Genera e imprime boletas de calificaciones en bloque por ciclo escolar, con opción a incluir sello, firma y acuse de recibido.
          </p>
        </button>
        <button type="button" onClick={() => setCurrentView('documentos-academicos')}
          className="reportes-tarjeta flex flex-col text-left p-6 rounded-2xl group">
          <div className="reportes-icono p-4 rounded-xl mb-4 self-start">
            <FileText className="text-blue-600 dark:text-blue-400" size={32} aria-hidden="true" />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Documentos académicos</h3>
          <p className="ui-texto-secundario text-sm">Genera constancias de estudios e historiales académicos para alumnos o DGP.</p>
        </button>
        <button type="button" onClick={() => setCurrentView('documentos-titulacion')}
          className="reportes-tarjeta flex flex-col text-left p-6 rounded-2xl group">
          <div className="reportes-icono p-4 rounded-xl mb-4 self-start">
            <GraduationCap className="text-blue-600 dark:text-blue-400" size={32} aria-hidden="true" />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Documentos de titulación</h3>
          <p className="ui-texto-secundario text-sm">Prepara la representación gráfica del título o diploma y el acta de examen o exención.</p>
        </button>
      </div>
    </div>
  );
};
