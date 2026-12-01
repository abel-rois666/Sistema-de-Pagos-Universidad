import { ArrowLeft, Filter, Plus, X } from 'lucide-react';
import MenuOperaciones, { type OpcionOperacion } from './MenuOperaciones';
import Buscador from '../ui/Buscador';
import './gestionAlumnos.css';

export default function CabeceraGestionAlumnos({onBack,onNuevo,ocupado,herramientas,busqueda,onBusqueda,onFiltros,filtrosAbiertos,filtros,total}: {
  onBack:()=>void;onNuevo?:()=>void;ocupado:boolean;herramientas:OpcionOperacion[];busqueda:string;onBusqueda:(v:string)=>void;onFiltros:()=>void;filtrosAbiertos:boolean;
  filtros:{etiqueta:string;quitar:()=>void}[];total:number;
}) {
  return <><nav className="alumnos-regreso" aria-label="Regresar desde alumnos"><button type="button" onClick={onBack}><ArrowLeft size={17}/>Volver al inicio</button></nav>
    <header className="alumnos-cabecera">
      <div className="alumnos-cabecera-titulo"><div><h1>Gestión de alumnos</h1><p>{onNuevo?'Consulta el padrón y administra los expedientes.':'Consulta el padrón y abre la ficha del alumno.'}</p></div>
        {(onNuevo || herramientas.length>0) && <div className="alumnos-cabecera-acciones">
          {herramientas.length>0 && <MenuOperaciones etiqueta="Herramientas" opciones={herramientas}/>}
          {onNuevo && <button type="button" className="ui-boton ui-boton-primario" onClick={onNuevo} disabled={ocupado}><Plus size={18}/>Nuevo alumno</button>}
        </div>}
      </div>
      <div className="alumnos-consulta">
        <Buscador className="alumnos-buscador" etiqueta="Buscar alumno" placeholder="Nombre, matrícula o programa…" valor={busqueda} onChange={onBusqueda}/>
        <button type="button" className="ui-boton ui-boton-secundario" onClick={onFiltros} aria-expanded={filtrosAbiertos} aria-controls="filtros-padron"><Filter size={18}/>Filtros{filtros.length>0&&<span className="alumnos-contador">{filtros.length}</span>}</button><p className="alumnos-resultados" aria-live="polite">{total.toLocaleString('es-MX')} {total===1?'resultado':'resultados'}</p></div>
      {!!filtros.length&&<div className="alumnos-filtros-aplicados" aria-label="Filtros aplicados">{filtros.map(f=><button key={f.etiqueta} type="button" onClick={f.quitar}>{f.etiqueta}<X size={13}/><span className="sr-only">Quitar filtro</span></button>)}</div>}
    </header></>;
}
