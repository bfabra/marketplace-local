-- ============================================================================
-- Datos de ejemplo SOLO para desarrollo (Supabase lo carga con "supabase db reset").
-- Las categorías y sus atributos no van acá: la lista estándar la cargan las
-- migraciones ..._4200 y ..._4300.
-- ============================================================================

-- Tarifas de envío de ejemplo (las reales las fija el dueño de la plataforma).
-- Sin tarifa activa el checkout no habilita la dirección de entrega.
insert into public.tarifas_envio (localidad_id, costo, activa)
select l.id,
       case l.slug
         when 'capital' then 2500
         when 'rawson' then 3000
         else 2999
       end,
       true
from public.localidades l
join public.provincias p on p.id = l.provincia_id
where p.slug = 'san-juan' or p.nombre ilike 'San Juan'
on conflict (localidad_id) do update
  set costo = excluded.costo, activa = true, actualizado_en = now();
