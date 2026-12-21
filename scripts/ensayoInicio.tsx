import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {useAtajoBuscadores} from '../src/hooks/useAtajoBuscadores';
import Buscador from '../src/components/ui/Buscador';
import SelectorBusqueda from '../src/components/ui/SelectorBusqueda';
import '../src/index.css';
import escudo from '../src/titulacion/documentos/assets/escudo-cuom.jpg';
const qs=new URLSearchParams(location.search);document.documentElement.classList.toggle('dark',qs.has('oscuro'));
window.fetch=async entrada=>{
 const url=new URL(entrada instanceof Request ? entrada.url : String(entrada),location.href);
 if(url.pathname.endsWith('/auth/v1/token')){
  return new Response(JSON.stringify({code:'invalid_credentials',message:'Invalid login credentials'}),{status:400,headers:{'Content-Type':'application/json'}});
 }
 if(url.pathname.endsWith('/configuracion_app')){
  return Response.json([{id:'app_title',valor:'CUOM Gestión'},{id:'app_logo',valor:escudo}]);
 }
 return new Response('[]',{headers:{'Content-Type':'application/json'}});
};
const root=createRoot(document.getElementById('root')!);
if(qs.has('atajos')){
 function EnsayoAtajos(){
  useAtajoBuscadores();
  const [valor,setValor]=React.useState('');
  const [abierto,setAbierto]=React.useState(false);
  return <main>
   <Buscador etiqueta="Buscar en página" placeholder="Nombre" valor={valor} onChange={setValor}/>
   <input type="search" aria-label="Buscar en segundo listado"/>
   <input type="search" disabled aria-label="Buscar deshabilitado"/>
   <button type="button" onClick={()=>setAbierto(true)}>Abrir diálogo</button>
   {abierto&&<section role="dialog" aria-modal="true" aria-label="Ensayo">
    <SelectorBusqueda id="ensayo-selector" etiqueta="Concepto" value="" opciones={[{value:'uno',label:'Concepto de ensayo'}]} onChange={()=>{}}/>
   </section>}
  </main>;
 }
 root.render(<EnsayoAtajos/>);
}else if(qs.has('login')){
 const {default:Login}=await import('../src/components/Login');
 root.render(<Login onLogin={()=>{throw new Error('El ensayo no debe iniciar sesión.');}}/>);
}else{
 const {useAppStore}=await import('../src/store/useAppStore');
 useAppStore.setState({currentUser:{id:'ficticio',rol:qs.get('rol')||'ADMINISTRADOR',username:'Ensayo'} as any});
 const {default:InicioArea}=await import('../src/app/InicioArea');
 function EnsayoInicio(){
  useAtajoBuscadores();
  return <main className="min-h-screen bg-slate-50 dark:bg-slate-950"><InicioArea/></main>;
 }
 root.render(<MemoryRouter><EnsayoInicio/></MemoryRouter>);
}
