-- ============================================================================
-- Subcategoría de producto «Ropa unisex» (maqueta merchant: Indumentaria y calzado).
-- Antes solo existía como subrubro de tienda (..._5700). Misma ficha que la ropa:
-- variantes Talle y Color; el resto se hereda del padre.
-- ============================================================================

do $$
declare
  v_padre uuid;
  v_id uuid;
  v_talle uuid;
  v_color uuid;
begin
  select id into v_padre
  from public.categorias
  where ruta = '/indumentaria-y-calzado/' and padre_id is null;

  if v_padre is null then
    raise exception 'No está la categoría Indumentaria y calzado';
  end if;

  if exists (
    select 1 from public.categorias
    where padre_id = v_padre and lower(nombre) = 'ropa unisex'
  ) then
    select id into v_id
    from public.categorias
    where padre_id = v_padre and lower(nombre) = 'ropa unisex';
  else
    -- Después de «Ropa de hombre» (orden 2), como en la maqueta.
    update public.categorias
    set orden = orden + 1
    where padre_id = v_padre and orden >= 3;

    insert into public.categorias (padre_id, nombre, slug, orden)
    values (v_padre, 'Ropa unisex', 'ropa-unisex', 3)
    returning id into v_id;
  end if;

  select id into v_talle from public.atributos where nombre = 'Talle';
  select id into v_color from public.atributos where nombre = 'Color';

  if v_talle is null or v_color is null then
    raise exception 'Faltan los atributos Talle o Color';
  end if;

  insert into public.categorias_atributos (categoria_id, atributo_id, obligatorio, define_variante, orden)
  values
    (v_id, v_talle, true, true, 1),
    (v_id, v_color, true, true, 2)
  on conflict (categoria_id, atributo_id) do update
    set obligatorio = true, define_variante = true;
end $$;
