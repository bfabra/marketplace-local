-- ============================================================================
-- Plan Gratuito: hasta 25 productos publicados (antes 3 por alineación maqueta).
-- El valor es parametrizable: el superadmin lo cambia en
-- Admin → Suscripciones → Planes (`pkg_admin.guardar_plan` / max_productos).
-- ============================================================================

update public.planes
set max_productos = 25
where es_gratis
   or nombre in ('Plan Gratuito', 'Starter', 'Gratis');
