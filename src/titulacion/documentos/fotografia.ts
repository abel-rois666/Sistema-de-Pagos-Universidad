export const MARCO_TITULO = { ancho: 60, alto: 90 };
export const MARCO_ACTA = { ancho: 37.1, alto: 59.9 };
export const ENCUADRE_INICIAL = { aumento: 1, horizontal: 50, vertical: 50 };
export type Encuadre = typeof ENCUADRE_INICIAL;

export function encuadrarFoto(ancho: number, alto: number, marco: { ancho: number; alto: number }, encuadre: Encuadre) {
  const escala = Math.max(marco.ancho / ancho, marco.alto / alto) * encuadre.aumento;
  const visibleAncho = marco.ancho / escala, visibleAlto = marco.alto / escala;
  return {
    x: Math.max(0, ancho - visibleAncho) * encuadre.horizontal / 100,
    y: Math.max(0, alto - visibleAlto) * encuadre.vertical / 100,
    ancho: visibleAncho,
    alto: visibleAlto,
  };
}

export function recortarFoto(foto: HTMLImageElement, marco: typeof MARCO_TITULO, encuadre: Encuadre): string {
  const recorte = encuadrarFoto(foto.naturalWidth, foto.naturalHeight, marco, encuadre);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(marco.ancho / 25.4 * 300);
  canvas.height = Math.ceil(marco.alto / 25.4 * 300);
  const contexto = canvas.getContext('2d', { alpha: false });
  if (!contexto) throw new Error('El navegador no pudo preparar la fotografía.');
  contexto.fillStyle = '#fff';
  contexto.fillRect(0, 0, canvas.width, canvas.height);
  contexto.imageSmoothingQuality = 'high';
  contexto.drawImage(foto, recorte.x, recorte.y, recorte.ancho, recorte.alto, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.94);
}

export interface FotoCargada { imagen: HTMLImageElement; url: string; nombre: string }

export async function cargarFotoDocumento(archivo: File): Promise<FotoCargada> {
  if (!archivo.size || archivo.size > 12 * 1024 * 1024) throw new Error('Adjunta una fotografía de hasta 12 MB.');
  const bytes = new Uint8Array(await archivo.slice(0, 8).arrayBuffer());
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((valor, indice) => bytes[indice] === valor);
  if (!jpeg && !png) throw new Error('La fotografía debe ser JPG o PNG.');
  const url = URL.createObjectURL(archivo);
  const imagen = new Image();
  imagen.src = url;
  try {
    await imagen.decode();
    if (!imagen.naturalWidth || !imagen.naturalHeight || imagen.naturalWidth * imagen.naturalHeight > 40000000)
      throw new Error('Selecciona una fotografía de hasta 40 megapíxeles.');
    return { imagen, url, nombre: archivo.name };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error instanceof Error && !(error instanceof DOMException) ? error : new Error('El navegador no pudo abrir la fotografía.');
  }
}
