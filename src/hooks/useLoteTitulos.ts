import { useEffect, useRef, useState } from 'react';
import type { VersionDocumentoTitulacion } from '../titulacion/documentos/dominio';
import { ENCUADRE_INICIAL } from '../titulacion/documentos/fotografia';
import { detectarFoliosDuplicados, puedePrepararVersion, rutaPdfLote, sugerirFotosPorFolio, type FilaLoteTitulo } from '../titulacion/documentos/loteTitulos';
import { comprobarExpedientesLote, mensajeLoteTitulo, prepararGeneradorLote } from '../titulacion/documentos/operacionesLoteTitulos';
import { abrirXmlTitulo } from '../titulacion/documentos/xmlTitulo';

async function cotejar(filas: FilaLoteTitulo[], seleccion: FilaLoteTitulo[]): Promise<FilaLoteTitulo[]> {
  const resultados = await comprobarExpedientesLote(seleccion);
  return filas.map(fila => {
    const cotejo = resultados.get(fila.id);
    if (!cotejo) return fila;
    return cotejo.huella && cotejo.huella === fila.cotejo?.huella ? { ...fila, cotejo }
      : { ...fila, cotejo, revisadas: [], exportadas: [], erroresPdf: {} };
  });
}

function aplicarFotos(filas: FilaLoteTitulo[], fotos: File[], paraFilas?: Set<string>) {
  const sugeridas = sugerirFotosPorFolio(filas, fotos);
  return filas.map(fila => {
    const archivo = sugeridas.get(fila.id);
    return archivo && (!paraFilas || paraFilas.has(fila.id))
      ? { ...fila, foto: { archivo, encuadre: ENCUADRE_INICIAL, sugerida: true } } : fila;
  });
}

export function useLoteTitulos(versiones: VersionDocumentoTitulacion[]) {
  const [filas, setFilas] = useState<FilaLoteTitulo[]>([]);
  const [fotos, setFotos] = useState<File[]>([]);
  const [progreso, setProgreso] = useState('');
  const [error, setError] = useState('');
  const [paquete, setPaquete] = useState<{ url: string; nombre: string; total: number } | null>(null);
  const generador = useRef<ReturnType<typeof prepararGeneradorLote> | null>(null);
  const ocupado = useRef(false);
  const siguienteId = useRef(0);
  const duplicados = detectarFoliosDuplicados(filas);
  const piezasListas = filas.flatMap(fila => versiones.filter(version => puedePrepararVersion(fila, version, duplicados.has(fila.id))
    && fila.revisadas.includes(version) && !fila.exportadas.includes(version)).map(version => ({ id: fila.id, version })));
  const pendientes = filas.length * versiones.length - piezasListas.length
    - filas.reduce((total, fila) => total + versiones.filter(v => !duplicados.has(fila.id) && fila.exportadas.includes(v)).length, 0);

  useEffect(() => () => { if (paquete) URL.revokeObjectURL(paquete.url); }, [paquete]);

  async function ejecutar(mensaje: string, trabajo: () => Promise<void>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setProgreso(mensaje);
    setError('');
    try { await trabajo(); }
    catch (fallo) { setError(mensajeLoteTitulo(fallo)); }
    finally { ocupado.current = false; setProgreso(''); }
  }

  const cargarXml = (archivos: File[], reemplazo?: string) => ejecutar('Leyendo XML y cotejando expedientes…', async () => {
    const nuevas: FilaLoteTitulo[] = [];
    for (const archivo of archivos) {
      const fila = { id: reemplazo ?? String(++siguienteId.current), archivo: archivo.name, revisadas: [], exportadas: [] };
      try { nuevas.push({ ...fila, xml: await abrirXmlTitulo(archivo) }); }
      catch (error) { nuevas.push({ ...fila, errorXml: mensajeLoteTitulo(error) }); }
    }
    if (reemplazo && nuevas[0]?.errorXml && filas.some(fila => fila.id === reemplazo && fila.xml)) {
      setFilas(filas.map(fila => fila.id === reemplazo ? { ...fila, errorReemplazoXml: nuevas[0].errorXml } : fila));
      return;
    }
    const combinadas = reemplazo ? filas.map(fila => fila.id === reemplazo ? nuevas[0] : fila) : [...filas, ...nuevas];
    setFilas(aplicarFotos(await cotejar(combinadas, nuevas), fotos, new Set(nuevas.map(fila => fila.id))));
  });

  const volverAComprobar = (id?: string) => ejecutar('Volviendo a comprobar el expediente…', async () => {
    setFilas(await cotejar(filas, id ? filas.filter(fila => fila.id === id) : filas));
  });

  function cargarFotos(archivos: File[]) {
    const candidatas = [...fotos, ...archivos];
    setFotos(candidatas);
    setFilas(anteriores => aplicarFotos(anteriores.map(fila => fila.foto?.sugerida && !fila.revisadas.includes('digital')
      ? { ...fila, foto: undefined } : fila), candidatas));
  }

  function cambiarFoto(id: string, foto?: FilaLoteTitulo['foto']) {
    setFilas(anteriores => anteriores.map(fila => fila.id === id ? { ...fila, foto,
      revisadas: fila.revisadas.filter(v => v !== 'digital'), exportadas: fila.exportadas.filter(v => v !== 'digital'),
      erroresPdf: { ...fila.erroresPdf, digital: undefined } } : fila));
  }

  function marcarRevisada(id: string, version: VersionDocumentoTitulacion, revisada: boolean) {
    setFilas(anteriores => anteriores.map(fila => fila.id === id ? { ...fila,
      revisadas: [...fila.revisadas.filter(v => v !== version), ...(revisada ? [version] : [])],
      erroresPdf: { ...fila.erroresPdf, [version]: undefined } } : fila));
  }

  function quitarFila(id: string) { setFilas(anteriores => anteriores.filter(fila => fila.id !== id)); }

  async function generarPdf(fila: FilaLoteTitulo, version: VersionDocumentoTitulacion) {
    generador.current ??= prepararGeneradorLote().catch(error => { generador.current = null; throw error; });
    return (await generador.current)(fila, version);
  }

  const generarZip = () => ejecutar('Comprobando los expedientes antes de generar…', async () => {
    const seleccionados = new Set(piezasListas.map(p => p.id));
    const vigentes = await cotejar(filas, filas.filter(fila => seleccionados.has(fila.id)));
    setFilas(vigentes);
    const porId = new Map(vigentes.map(fila => [fila.id, fila]));
    const piezas = piezasListas.flatMap(pieza => {
      const fila = porId.get(pieza.id);
      return fila?.revisadas.includes(pieza.version) && puedePrepararVersion(fila, pieza.version, duplicados.has(fila.id))
        ? [{ fila, version: pieza.version }] : [];
    });
    if (!piezas.length) throw new Error('Los expedientes requieren otra revisión. Consulta los pendientes.');

    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    const nombres = new Set<string>();
    const resultados = new Map<string, Partial<Record<VersionDocumentoTitulacion, string | null>>>();
    for (const [indice, { fila, version }] of piezas.entries()) {
      setProgreso(`Generando PDF ${indice + 1} de ${piezas.length}…`);
      await new Promise<void>(resolver => setTimeout(resolver, 0));
      const resultado = resultados.get(fila.id) ?? {};
      resultados.set(fila.id, resultado);
      try {
        const pdf = await generarPdf(fila, version);
        const base = rutaPdfLote(fila, version);
        let nombre = `${base}.pdf`;
        for (let n = 2; nombres.has(nombre.toUpperCase()); n++) nombre = `${base}-${n}.pdf`;
        nombres.add(nombre.toUpperCase());
        zip.file(nombre, pdf);
        resultado[version] = null;
      } catch (fallo) { resultado[version] = mensajeLoteTitulo(fallo); }
    }

    if (nombres.size) {
      setProgreso('Preparando el archivo ZIP…');
      const blob = await zip.generateAsync({ type: 'blob' });
      const fecha = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(new Date());
      setPaquete({ url: URL.createObjectURL(blob), nombre: `Titulos-${fecha}.zip`, total: nombres.size });
    }
    setFilas(vigentes.map(fila => {
      const resultado = resultados.get(fila.id);
      if (!resultado) return fila;
      const exportadas = [...fila.exportadas];
      const erroresPdf = { ...fila.erroresPdf };
      for (const version of versiones) {
        if (resultado[version] === undefined) continue;
        if (resultado[version] === null) exportadas.push(version);
        erroresPdf[version] = resultado[version] ?? undefined;
      }
      return { ...fila, exportadas, erroresPdf };
    }));
    if (!nombres.size) setError('No se generaron PDF. Revisa el motivo en cada documento.');
  });

  return { filas, fotos, duplicados, progreso, error, paquete, piezasListas, pendientes, cargarXml, cargarFotos,
    volverAComprobar, cambiarFoto, marcarRevisada, quitarFila, generarPdf, generarZip };
}
