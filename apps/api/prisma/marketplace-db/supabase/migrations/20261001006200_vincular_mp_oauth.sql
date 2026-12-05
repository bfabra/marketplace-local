-- ============================================================================
-- Vinculación real de Mercado Pago (OAuth): el API intercambia el code y
-- guarda tokens cifrados. Solo el servidor la llama (como vincular_mp_prueba);
-- no se otorga a anon/authenticated.
-- ============================================================================

create or replace function pkg_tiendas.vincular_mp(
  p_usuario uuid,
  p_tienda uuid,
  p_mp_user_id text,
  p_access_token_cifrado text,
  p_refresh_token_cifrado text,
  p_expira_en timestamptz
) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.tiendas where id = p_tienda and propietario_id = p_usuario) then
    raise exception 'Solo el dueño puede vincular Mercado Pago' using errcode = 'TC403';
  end if;

  if nullif(trim(p_mp_user_id), '') is null
     or nullif(trim(p_access_token_cifrado), '') is null
     or nullif(trim(p_refresh_token_cifrado), '') is null then
    raise exception 'Faltan datos de la cuenta de Mercado Pago' using errcode = 'TC400';
  end if;

  if p_expira_en <= now() then
    raise exception 'El token de Mercado Pago ya está vencido' using errcode = 'TC400';
  end if;

  insert into public.cuentas_mp_tienda
    (tienda_id, mp_user_id, access_token_cifrado, refresh_token_cifrado, expira_en)
  values (
    p_tienda,
    trim(p_mp_user_id),
    trim(p_access_token_cifrado),
    trim(p_refresh_token_cifrado),
    p_expira_en
  )
  on conflict (tienda_id) do update set
    mp_user_id            = excluded.mp_user_id,
    access_token_cifrado  = excluded.access_token_cifrado,
    refresh_token_cifrado = excluded.refresh_token_cifrado,
    expira_en             = excluded.expira_en,
    actualizado_en        = now();
end $$;

revoke execute on function pkg_tiendas.vincular_mp(uuid, uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
