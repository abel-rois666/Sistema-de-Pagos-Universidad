-- Reconoce facturas alfanuméricas en el estatus histórico del concepto.
-- Requiere 20261118150000_requisitos_titulacion_por_programa.sql.
begin;

do $preflight$
begin
  if to_regprocedure('public._titulacion_estado_pago_v1(text)') is null then
    raise exception 'Falta el intérprete de pago de requisitos de titulación por programa.';
  end if;
end $preflight$;

create or replace function public._titulacion_estado_pago_v1(p_texto text) returns text
language plpgsql immutable set search_path=pg_catalog,public as $$
declare
  t text;
  medio text;
  comprobante text;
  folio constant text := '(?:R-[0-9]+|F-(?=[A-Z0-9-]*[0-9])[A-Z0-9]+(?:-[A-Z0-9]+)*)';
begin
  t := regexp_replace(btrim(translate(upper(coalesce(p_texto,'')),'ÁÉÍÓÚÜÑ','AEIOUUN')),'\s+',' ','g');
  if t='' or t ~ '\m(NO\s+PAGADO|PENDIENTE|CANCELADO|BAJA|ABONO|RESTA)\M' then
    return 'pendiente';
  end if;
  if t ~ '^(PAGADO|LIQUIDADO)(\M|$)' then return 'pagado'; end if;

  medio := '(EFECTIVO|DEPOSITO( BANCARIO)?|TRANSFERENCIA( BANCARIA)?|TARJETA( DE)? (DEBITO|CREDITO))';
  comprobante := folio || '(\s*\((' || medio || '|PAGADO( \$\s*[\d,.]+| CON BECA))\))?';
  if t ~ ('^' || comprobante || '(\s*[;,]\s*' || comprobante || ')*$') then return 'pagado'; end if;
  return 'revisar';
end $$;

commit;
