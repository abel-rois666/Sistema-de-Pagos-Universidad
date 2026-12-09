export const MARCO_TITULO = { ancho: 60, alto: 90 };
export const MARCO_ACTA = { ancho: 37.1, alto: 59.9 };
export const ENCUADRE_INICIAL = { aumento: 1, horizontal: 50, vertical: 50, rotacion: 0 };
export type Encuadre = typeof ENCUADRE_INICIAL;

export function encuadrarFoto(ancho: number, alto: number, marco: { ancho: number; alto: number }, encuadre: Encuadre) {
  const angulo = (encuadre.rotacion ?? 0) * Math.PI / 180;
  const cos = Math.cos(angulo), sen = Math.sin(angulo);
  const c = Math.abs(cos), s = Math.abs(sen);
  // El marco completo debe quedar dentro de la foto, incluso al inclinarla.
  const anchoNecesario = marco.ancho * c + marco.alto * s;
  const altoNecesario = marco.ancho * s + marco.alto * c;
  const escala = Math.max(anchoNecesario / ancho, altoNecesario / alto) * encuadre.aumento;
  const margenX = Math.max(0, (ancho * escala - anchoNecesario) / 2);
  const margenY = Math.max(0, (alto * escala - altoNecesario) / 2);

  const x = (1 - encuadre.horizontal / 50) * (c * margenX + s * margenY);
  const y = (1 - encuadre.vertical / 50) * (s * margenX + c * margenY);
  // Limita el desplazamiento sobre los ejes de la fotografía rotada.
  const localX = Math.max(-margenX, Math.min(margenX, cos * x + sen * y));
  const localY = Math.max(-margenY, Math.min(margenY, -sen * x + cos * y));
  return {
    escala, angulo,
    centroX: marco.ancho / 2 + cos * localX - sen * localY,
    centroY: marco.alto / 2 + sen * localX + cos * localY,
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
  contexto.scale(canvas.width / marco.ancho, canvas.height / marco.alto);
  contexto.translate(recorte.centroX, recorte.centroY);
  contexto.rotate(recorte.angulo);
  contexto.scale(recorte.escala, recorte.escala);
  contexto.drawImage(foto, -foto.naturalWidth / 2, -foto.naturalHeight / 2);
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
