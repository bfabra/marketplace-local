-- ============================================================================
-- Talles de ropa en plantillas y formularios:
--   · Letras de remera: S, M, L, XL, XXL, XXXL, XXXXL, XXXXXL (se saca XS)
--   · Números de talle: 1 a 16 (antes solo pares 2–16)
--   · Calzado sigue con 17–46
-- ============================================================================

do $$
declare
  v_talle uuid;
  v_opciones text[] :=
    array['S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', 'XXXXXL']
    || array(select g::text from generate_series(1, 46) g);
begin
  select id into v_talle from public.atributos where nombre = 'Talle' and tipo = 'lista';
  if v_talle is null then
    raise exception 'No está el atributo Talle';
  end if;

  insert into public.atributo_opciones (atributo_id, valor, orden)
  select v_talle, o.valor, o.n
  from unnest(v_opciones) with ordinality o(valor, n)
  on conflict (atributo_id, valor) do update set orden = excluded.orden;

  -- XS ya no se ofrece; solo se borra si ningún producto lo usa.
  delete from public.atributo_opciones o
  where o.atributo_id = v_talle
    and o.valor = 'XS'
    and not exists (
      select 1 from public.variante_opciones vo where vo.opcion_id = o.id
    )
    and not exists (
      select 1 from public.producto_atributos pa where pa.opcion_id = o.id
    );
end $$;
