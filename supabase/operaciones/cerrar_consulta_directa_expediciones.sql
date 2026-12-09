-- Ejecutar al publicar la nueva página y tras verificar la ruta de Cloudflare.
-- Los QR impresos conservan su enlace. La consulta protegida usa una función distinta.
begin;
revoke execute on function public.validar_expedicion_academica(uuid) from public, anon, authenticated;
commit;
