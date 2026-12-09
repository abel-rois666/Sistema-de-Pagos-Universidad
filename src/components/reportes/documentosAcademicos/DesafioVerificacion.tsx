import { useEffect, useRef, useState } from 'react';

interface Turnstile {
  render(elemento: HTMLElement, opciones: {
    sitekey: string;
    action: string;
    size: 'compact';
    callback: (token: string) => void;
    'error-callback': () => void;
    'expired-callback': () => void;
  }): string;
  remove(id: string): void;
}

const api = () => (window as Window & { turnstile?: Turnstile }).turnstile;
let carga: Promise<Turnstile> | undefined;

function cargarTurnstile() {
  const existente = api();
  if (existente) return Promise.resolve(existente);
  if (!carga) carga = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    const error = () => {
      window.clearTimeout(temporizador);
      script.remove();
      carga = undefined;
      reject(new Error('Verificación automática no disponible.'));
    };
    const temporizador = window.setTimeout(error, 10000);
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onerror = error;
    script.onload = () => {
      window.clearTimeout(temporizador);
      const cliente = api();
      if (cliente) resolve(cliente);
      else error();
    };
    document.head.append(script);
  });
  return carga;
}

export default function DesafioVerificacion({ siteKey, onToken, onReintentar }: {
  siteKey: string; onToken: (token: string) => void; onReintentar: () => void;
}) {
  const zona = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando');
  useEffect(() => {
    let vigente = true;
    let widget: string | undefined;
    void cargarTurnstile().then(cliente => {
      if (!vigente || !zona.current) return;
      widget = cliente.render(zona.current, {
        sitekey: siteKey, action: 'verificar_expedicion', size: 'compact',
        callback: token => { if (vigente) callback.current(token); },
        'error-callback': () => { if (vigente) setEstado('error'); },
        'expired-callback': () => { if (vigente) setEstado('error'); },
      });
      setEstado('listo');
    }).catch(() => { if (vigente) setEstado('error'); });
    return () => {
      vigente = false;
      if (widget) api()?.remove(widget);
    };
  }, [siteKey]);

  return <div className="da-desafio">
    <p>Completa la comprobación para continuar con la consulta.</p>
    {estado === 'cargando' && <p role="status">Preparando comprobación…</p>}
    <div ref={zona} aria-label="Comprobación de seguridad" />
    {estado === 'error' && <p>No se pudo completar la comprobación. Intenta nuevamente.</p>}
    <button type="button" className="ui-boton ui-boton-secundario" onClick={onReintentar}>Reintentar consulta</button>
  </div>;
}
