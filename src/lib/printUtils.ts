/**
 * Utilidad de impresión y PDF.
 * - printElement: abre un iframe aislado con estilos computados y ejecuta print()
 * - downloadElementAsPDF: convierte el elemento a imagen vía html-to-image y genera PDF con jsPDF
 */

// ─── Inline computed styles ─────────────────────────────────────────────────
function inlineComputedStyles(original: HTMLElement, clone: HTMLElement) {
  const computed = window.getComputedStyle(original);
  const props = [
    'display', 'flex-direction', 'align-items', 'justify-content', 'flex-wrap', 'flex', 'flex-shrink', 'flex-grow',
    'position', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
    'margin', 'padding', 'border', 'border-width', 'border-style', 'border-color', 'border-radius',
    'background', 'background-color', 'color',
    'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'line-height',
    'text-align', 'text-transform', 'text-decoration', 'white-space', 'word-break', 'text-overflow', 'overflow',
    'box-sizing', 'box-shadow',
    'table-layout', 'border-collapse', 'vertical-align',
    'opacity', 'visibility',
    'gap', 'row-gap', 'column-gap',
    'grid-template-columns', 'grid-template-rows',
  ];
  let style = '';
  for (const prop of props) {
    const val = computed.getPropertyValue(prop);
    if (val && val !== 'initial' && val !== 'normal' && val !== 'none' && val !== '0px' && val !== 'auto' && val !== 'start') {
      style += `${prop}:${val};`;
    }
  }
  style += `display:${computed.display};`;
  style += `box-sizing:${computed.boxSizing};`;
  if (computed.width !== 'auto') style += `width:${computed.width};`;

  clone.setAttribute('style', style);

  const origChildren = original.children;
  const cloneChildren = clone.children;
  for (let i = 0; i < origChildren.length && i < cloneChildren.length; i++) {
    inlineComputedStyles(origChildren[i] as HTMLElement, cloneChildren[i] as HTMLElement);
  }
}

const ALTO_CARTA_RECIBO = 1056;
const ANCHO_CARTA_RECIBO = 816;
const MARGEN_IMPRESION_CM = 0.4;

function compactarReciboSiCabe(recibo: HTMLElement, altoHoja: number) {
  if (recibo.getBoundingClientRect().height <= altoHoja) return;

  const copias = Array.from(recibo.querySelectorAll<HTMLElement>(':scope > [data-copia-recibo]'));
  const firmas = Array.from(recibo.querySelectorAll<HTMLElement>('[data-firma-recibo]'));
  const filasFirma = firmas.map(firma => firma.parentElement!);
  const bloques = [
    ...copias,
    ...recibo.querySelectorAll<HTMLElement>('[data-cuerpo-recibo]'),
    ...filasFirma,
    ...filasFirma.flatMap(fila => Array.from(fila.querySelectorAll<HTMLElement>(':scope > div'))),
  ];
  const estilosOriginales = bloques.map(el => ({ el, estilo: el.style.cssText }));

  // El clon conserva alturas calculadas al copiar estilos. Estos bloques deben poder ajustarse.
  bloques.forEach(el => { el.style.height = 'auto'; });

  copias.forEach((copia, indice) => {
    copia.style.marginBottom = '2px';
    if (indice > 0) copia.style.paddingTop = '2px';
  });
  firmas.forEach(firma => {
    firma.style.paddingTop = '2px';
    firma.style.paddingBottom = '2px';
  });

  // Si requiere otra hoja, conservar el espaciado normal.
  if (recibo.getBoundingClientRect().height > altoHoja) {
    estilosOriginales.forEach(({ el, estilo }) => { el.style.cssText = estilo; });
  }
}

// ─── printElement ───────────────────────────────────────────────────────────
/**
 * Imprime un elemento HTML en un iframe aislado.
 * Clona el contenido, inlinea estilos computados, y ejecuta print() en el iframe.
 */
export function printElement(sourceElement: HTMLElement, options?: { landscape?: boolean; encabezadoReporte?: string }): void {
  const clone = sourceElement.cloneNode(true) as HTMLElement;
  inlineComputedStyles(sourceElement, clone);
  const isLandscape = options?.landscape ?? false;
  const esRecibo = clone.hasAttribute('data-recibo-impresion');

  const iframe = document.createElement('iframe');
  iframe.style.cssText = `position:fixed;top:-10000px;left:-10000px;width:${isLandscape ? '1400' : '1100'}px;height:${isLandscape ? '1100' : '1400'}px;border:none;`;
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    document.body.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: white; margin: 0; padding: 0; }
    @page { size: letter ${isLandscape ? 'landscape' : 'portrait'}; margin: ${MARGEN_IMPRESION_CM}cm; }
    img { max-width: 100%; }
    @media print {
      [data-copia-recibo], [data-fila-recibo] { break-inside: avoid; }
      [data-recibo-impresion] { print-color-adjust: exact; }
    }
  </style>
</head>
<body></body>
</html>`);
  iframeDoc.close();

  if (options?.encabezadoReporte) {
    const encabezado = CSS.escape(options.encabezadoReporte.replace(/\s+/g, ' ').trim());
    const estilosPaginacion = iframeDoc.createElement('style');
    estilosPaginacion.textContent = `
      @page {
        margin-top: 1cm;
        margin-bottom: 0.9cm;
        @top-left { content: "${encabezado}"; font: 9pt sans-serif; color: #334155; }
        @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt sans-serif; color: #334155; }
      }
      @page :first {
        margin-top: 0.4cm;
        @top-left { content: none; }
      }
    `;
    iframeDoc.head.appendChild(estilosPaginacion);
  }

  iframeDoc.body.appendChild(clone);

  // Resetear propiedades del clon que impiden el flujo natural del contenido
  // (el div fuente usa position:fixed para estar fuera de pantalla)
  clone.style.position = 'static';
  clone.style.top = 'auto';
  clone.style.left = 'auto';
  clone.style.overflow = 'visible';
  clone.style.height = 'auto';
  clone.style.width = '100%';
  if (esRecibo) {
    clone.style.margin = '0';
    clone.style.minHeight = '0';
    clone.style.padding = '0'; // Los márgenes de impresión ya reservan espacio en cada hoja.
    const margenes = 2 * MARGEN_IMPRESION_CM * 96 / 2.54;
    clone.style.width = `${ANCHO_CARTA_RECIBO - margenes}px`;
    compactarReciboSiCabe(clone, Math.floor(ALTO_CARTA_RECIBO - margenes));
  }

  // Redimensionar iframe a la altura real del contenido para que el navegador pagine correctamente
  const contentHeight = iframeDoc.body.scrollHeight;
  iframe.style.height = `${contentHeight + 100}px`;

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  }, 300);
}

// ─── downloadElementAsPDF ──────────────────────────────────────────────────
/**
 * Convierte todas las imágenes del clone a data URLs para evitar problemas CORS.
 */
async function convertImagesToDataURL(element: HTMLElement): Promise<void> {
  const imgs = element.querySelectorAll('img');
  const promises = Array.from(imgs).map(async (img) => {
    if (!img.src || img.src.startsWith('data:')) return;
    try {
      const response = await fetch(img.src, { mode: 'cors' });
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });
      img.src = dataUrl;
    } catch {
      // Si falla el CORS, crear un canvas proxy
      try {
        const proxyImg = new Image();
        proxyImg.crossOrigin = 'anonymous';
        proxyImg.src = img.src;
        await new Promise<void>((resolve) => {
          proxyImg.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = proxyImg.naturalWidth;
            canvas.height = proxyImg.naturalHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(proxyImg, 0, 0);
              try {
                img.src = canvas.toDataURL('image/png');
              } catch {
                // Canvas taint — remove the image to avoid blocking PDF
                img.style.display = 'none';
              }
            }
            resolve();
          };
          proxyImg.onerror = () => {
            img.style.display = 'none'; // Hide broken image
            resolve();
          };
        });
      } catch {
        img.style.display = 'none';
      }
    }
  });
  await Promise.all(promises);
}

/**
 * Genera un PDF descargable a partir de un elemento HTML usando html-to-image + jsPDF.
 */
export async function downloadElementAsPDF(
  sourceElement: HTMLElement,
  fileName: string
): Promise<void> {
  const { toPng } = await import('html-to-image');
  const { default: jsPDF } = await import('jspdf');

  // Clonar e inlinear estilos
  const clone = sourceElement.cloneNode(true) as HTMLElement;
  inlineComputedStyles(sourceElement, clone);

  // Crear contenedor temporal visible pero fuera de vista
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:816px;background:white;z-index:-1;';
  container.appendChild(clone);
  document.body.appendChild(container);

  // Convertir imágenes a data URL para evitar CORS
  await convertImagesToDataURL(clone);

  // Esperar renderizado
  await new Promise(r => setTimeout(r, 300));

  try {
    const dataUrl = await toPng(clone, {
      quality: 1,
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      // Si hay imágenes que siguen fallando, usar placeholder transparente
      imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAAlwSFlzAAAWJQAAFiUBSVIk8AAAABl0RVh0U29mdHdhcmUAcGFpbnQubmV0IDQuMC4xMkMEa+wAAAANSURBVBhXY2BgYPgPAAEEAQBWpOvLAAAAAElFTkSuQmCC',
    });

    // Cargar imagen para obtener dimensiones
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Error al cargar imagen generada'));
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'px',
      format: [img.width / 2, img.height / 2],
    });
    pdf.addImage(dataUrl, 'PNG', 0, 0, img.width / 2, img.height / 2);
    pdf.save(fileName);
  } finally {
    document.body.removeChild(container);
  }
}

function paginarCopiasRecibo(recibo: HTMLElement, contenedor: HTMLElement): HTMLElement[] {
  if (recibo.getBoundingClientRect().height <= ALTO_CARTA_RECIBO) return [recibo];

  const copias = Array.from(recibo.querySelectorAll<HTMLElement>(':scope > [data-copia-recibo]'));
  if (!copias.length) return [recibo];

  const estilos = getComputedStyle(recibo);
  const altoDisponible = ALTO_CARTA_RECIBO - parseFloat(estilos.paddingTop) - parseFloat(estilos.paddingBottom);
  const medidas = copias.map(copia => ({ copia, alto: copia.getBoundingClientRect().height + parseFloat(getComputedStyle(copia).marginBottom) }));
  const paginas: HTMLElement[] = [];
  let pagina: HTMLElement | undefined;
  let altoUsado = 0;
  for (const { copia, alto } of medidas) {
    if (!pagina || altoUsado + alto > altoDisponible) {
      pagina = recibo.cloneNode(false) as HTMLElement;
      contenedor.append(pagina);
      paginas.push(pagina);
      altoUsado = 0;
    }
    pagina.append(copia);
    altoUsado += alto;
  }
  recibo.remove();
  return paginas;
}

async function crearPdfRecibo(sourceElement: HTMLElement) {
  const [{ toCanvas }, { default: jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);

  const clone = sourceElement.cloneNode(true) as HTMLElement;
  inlineComputedStyles(sourceElement, clone);
  Object.assign(clone.style, { width: `${ANCHO_CARTA_RECIBO}px`, height: 'auto', minHeight: `${ALTO_CARTA_RECIBO}px`, margin: '0' });

  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:816px;background:white;z-index:-1;';
  container.appendChild(clone);
  document.body.appendChild(container);

  try {
    await convertImagesToDataURL(clone);
    await document.fonts.ready;
    compactarReciboSiCabe(clone, ALTO_CARTA_RECIBO);
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter', compress: true });
    const anchoPagina = pdf.internal.pageSize.getWidth();
    const altoPagina = pdf.internal.pageSize.getHeight();
    const paginas = paginarCopiasRecibo(clone, container);
    for (const [indice, pagina] of paginas.entries()) {
      const canvas = await toCanvas(pagina, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIABQABNjN9GQAAAAlwSFlzAAAWJQAAFiUBSVIk8AAAABl0RVh0U29mdHdhcmUAcGFpbnQubmV0IDQuMC4xMkMEa+wAAAANSURBVBhXY2BgYPgPAAEEAQBWpOvLAAAAAElFTkSuQmCC',
      });
      const escala = Math.min(anchoPagina / canvas.width, altoPagina / canvas.height);
      const ancho = canvas.width * escala;
      const alto = canvas.height * escala;
      if (indice > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG',
        (anchoPagina - ancho) / 2, (altoPagina - alto) / 2, ancho, alto);
    }
    return pdf;
  } finally {
    container.remove();
  }
}

export async function descargarReciboPdf(sourceElement: HTMLElement, fileName: string): Promise<void> {
  (await crearPdfRecibo(sourceElement)).save(fileName);
}

export async function generarReciboPdfBlob(sourceElement: HTMLElement): Promise<Blob> {
  return (await crearPdfRecibo(sourceElement)).output('blob');
}
