export function normalizarTelefonoMx(tel: string | null | undefined): string | null {
  if (!tel) return null;
  const digitos = tel.replace(/\D/g, '');
  if (digitos.length === 10) return digitos;
  if (digitos.length === 12 && digitos.startsWith('52')) return digitos.slice(2);
  if (digitos.length === 13 && digitos.startsWith('521')) return digitos.slice(3);
  return null;
}

export function construirEnlaceWhatsApp(
  tel: string | null | undefined,
  mensaje: string,
): string | null {
  const normalizado = normalizarTelefonoMx(tel);
  if (!normalizado) return null;
  const texto = mensaje.trim();
  const base = `https://wa.me/52${normalizado}`;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}
