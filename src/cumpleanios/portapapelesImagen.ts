/**
 * Convierte cualquier imagen descargada a PNG para máxima compatibilidad con ClipboardItem.
 */
async function convertirBlobAPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('No se pudo preparar la imagen.');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(res => {
      if (res) resolve(res);
      else reject(new Error('No se pudo convertir la imagen a PNG.'));
    }, 'image/png');
  });
}

function descargarBlob(blob: Blob, nombreArchivo: string) {
  const urlObj = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = urlObj;
  a.download = nombreArchivo || 'felicitacion-cuom.png';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(urlObj), 1000);
}

/**
 * Intenta copiar la imagen como PNG al portapapeles. Si el navegador o contexto
 * no soporta ClipboardItem de imágenes, descarga el archivo como respaldo automático.
 */
export async function copiarImagenODescargar(
  url: string,
  nombreArchivo: string,
): Promise<'COPIADA' | 'DESCARGADA'> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error('No se pudo obtener la imagen del diseño.');
  const blobOriginal = await resp.blob();
  const nombreFinal = nombreArchivo.toLowerCase().endsWith('.png')
    ? nombreArchivo
    : `${nombreArchivo.replace(/\.[^.]+$/, '') || 'felicitacion-cuom'}.png`;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const pngBlob = await convertirBlobAPng(blobOriginal);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      return 'COPIADA';
    }
  } catch {
    // Respaldo automático de descarga si el navegador bloquea el portapapeles.
  }

  descargarBlob(blobOriginal, nombreFinal);
  return 'DESCARGADA';
}
