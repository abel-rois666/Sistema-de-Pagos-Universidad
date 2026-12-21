import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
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
if(qs.has('login')){
 const {default:Login}=await import('../src/components/Login');
 root.render(<Login onLogin={()=>{throw new Error('El ensayo no debe iniciar sesión.');}}/>);
}else{
 const {useAppStore}=await import('../src/store/useAppStore');
 useAppStore.setState({currentUser:{id:'ficticio',rol:qs.get('rol')||'ADMINISTRADOR',username:'Ensayo'} as any});
 const {default:InicioArea}=await import('../src/app/InicioArea');
 root.render(<MemoryRouter><main className="min-h-screen bg-slate-50 dark:bg-slate-950"><InicioArea/></main></MemoryRouter>);
}
