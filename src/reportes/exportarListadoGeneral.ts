import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Alumno } from '../types';
import { etiquetaColumnaListado,fechaLegibleListado,type ColumnaListado } from './listadoGeneral';

export function pdfListadoGeneral(alumnos:readonly Alumno[],columnas:readonly ColumnaListado[],fecha:string,filtros:string[]){
 const ancho=columnas.reduce((n,c)=>n+c.ancho,0),doc=new jsPDF({orientation:ancho>185?'landscape':'portrait',format:'a4'});
 const anchoPagina=doc.internal.pageSize.getWidth(),altoPagina=doc.internal.pageSize.getHeight();
 const titulo='Listado general de alumnos';
 const inicioContinuacion=32;
 let y=22;
 doc.setFontSize(9);
 for(const texto of [...filtros,`Alumnos: ${alumnos.length}`,columnas.some(c=>c.id==='edad')?`Edad calculada al ${fechaLegibleListado(fecha)}. Datos generales actuales.`:'Datos generales actuales.']){
  const lineas=doc.splitTextToSize(texto,anchoPagina-28) as string[];
  for(const linea of lineas){if(y>altoPagina-22){doc.addPage();y=inicioContinuacion;}doc.text(linea,14,y);y+=4.5;}
 }
 if(y>altoPagina-45){doc.addPage();y=inicioContinuacion;}
 autoTable(doc,{startY:y+3,columns:columnas.map(c=>({header:etiquetaColumnaListado(c,fecha),dataKey:c.id})),body:alumnos.map(a=>Object.fromEntries(columnas.map(c=>[c.id,c.valor(a,fecha)]))),
  theme:'grid',rowPageBreak:'avoid',styles:{fontSize:8,cellPadding:2,overflow:'linebreak'},headStyles:{fillColor:[20,86,240]},margin:{left:14,right:14,top:inicioContinuacion,bottom:16},
  columnStyles:Object.fromEntries(columnas.map(c=>[c.id,{cellWidth:c.ancho}])),horizontalPageBreak:true,horizontalPageBreakRepeat:'nombre',horizontalPageBreakBehaviour:'afterAllRows'
 });
 const paginas=doc.getNumberOfPages();
 const ciclo=filtros.find(texto=>texto.startsWith('Ciclo de referencia:'));
 for(let pagina=1;pagina<=paginas;pagina++){
  doc.setPage(pagina);
  doc.setFont('helvetica','bold');
  doc.setFontSize(15);
  doc.setTextColor(23,32,51);
  doc.text(titulo,14,14);
  doc.setFont('helvetica','normal');
  doc.setFontSize(9);
  if(pagina>1){
   const contexto=ciclo || (filtros.length ? 'Consulta los filtros al inicio del reporte.' : 'Datos generales actuales.');
   const lineas=doc.splitTextToSize(contexto,anchoPagina-28) as string[];
   doc.text(lineas.length<=2 ? lineas : 'Consulta el ciclo y los filtros al inicio del reporte.',14,20);
  }
  doc.text(`Página ${pagina} de ${paginas}`,anchoPagina-14,altoPagina-8,{align:'right'});
 }
 return doc;
}
