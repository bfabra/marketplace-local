import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { ejecutar, llamar, prisma } from '../../config/db.js';
import { AppError } from '../../common/errors/app-error.js';
import { cifrarSecreto, descifrarSecreto } from '../../common/utils/crypto-secreto.js';
import { mpOAuthConfigurado } from './mp-oauth.js';

const PREFERENCES_URL = 'https://api.mercadopago.com/checkout/preferences';
const PAYMENTS_URL = 'https://api.mercadopago.com/v1/payments';
const OAUTH_TOKEN_URL = 'https://api.mercadopago.com/oauth/token';

export function mpPagosConfigurado() {
  return Boolean(env.MP_ACCESS_TOKEN?.trim());
}

export function monedaMp() {
  const c = env.MP_CURRENCY?.trim().toUpperCase();
  return c && /^[A-Z]{3}$/.test(c) ? c : 'ARS';
}

/** external_reference de Preference de suscripción: plan:user:tienda:planId */
export const PREF_PLAN = 'plan:';

export function parseReferenciaPlan(ref: string): { userId: string; tiendaId: string; planId: string } | null {
  if (!ref.startsWith(PREF_PLAN)) return null;
  const partes = ref.slice(PREF_PLAN.length).split(':');
  if (partes.length !== 3) return null;
  const [userId, tiendaId, planId] = partes;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(userId) || !uuid.test(tiendaId) || !uuid.test(planId)) return null;
  return { userId, tiendaId, planId };
}

/**
 * Origen HTTPS del API para notification_url.
 * Nunca devolvemos localhost en production (MP suele romper el checkout).
 */
function origenApi(): string | null {
  const candidatos: Array<string | undefined> = [
    env.API_PUBLIC_ORIGIN,
    env.MP_REDIRECT_URI,
    process.env.RENDER_EXTERNAL_URL,
    // Con rewrite Vercel→Render, el webhook puede llegar por la URL de la web.
    env.NODE_ENV === 'production' ? env.WEB_ORIGIN : undefined,
  ];
  for (const raw of candidatos) {
    if (!raw?.trim()) continue;
    try {
      const u = new URL(raw.trim());
      if (u.protocol === 'https:' || (u.protocol === 'http:' && env.NODE_ENV !== 'production')) {
        return u.origin;
      }
    } catch {
      /* siguiente */
    }
  }
  if (env.NODE_ENV !== 'production') return `http://localhost:${env.PORT}`;
  return null;
}

function tokenPlataforma(): string {
  if (!env.MP_ACCESS_TOKEN?.trim()) {
    throw new AppError('Falta MP_ACCESS_TOKEN en el servidor para cobrar con Mercado Pago.', 503);
  }
  return env.MP_ACCESS_TOKEN.trim();
}

/** ¿La web es localhost? MP no acepta auto_return con back_urls locales. */
function origenWebEsLocal(web: string) {
  try {
    const host = new URL(web).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return true;
  }
}

/**
 * back_urls de vuelta al marketplace + auto_return solo si la URL es pública.
 * En local: sin auto_return (evita "auto_return invalid. back_url.success must be defined").
 */
function urlsVueltaPago(vueltaBase: string): Record<string, unknown> {
  const base = vueltaBase.replace(/\/$/, '');
  const back_urls = {
    success: `${base}?pago=aprobado`,
    pending: `${base}?pago=pendiente`,
    failure: `${base}?pago=error`,
  };
  if (origenWebEsLocal(env.WEB_ORIGIN)) {
    return { back_urls };
  }
  return { back_urls, auto_return: 'approved' as const };
}

type PedidoPago = {
  id: string;
  numero: number;
  total: number;
  estado_pago: string;
  tienda_ids: string[];
};

type CuentaMp = {
  tienda_id: string;
  mp_user_id: string;
  access_token_cifrado: string;
  refresh_token_cifrado: string;
  expira_en: Date;
};

async function pedidoParaPago(pedidoId: string): Promise<PedidoPago> {
  const r = await llamar<PedidoPago | null>(
    prisma,
    Prisma.sql`
      select jsonb_build_object(
        'id', p.id,
        'numero', p.numero,
        'total', p.total,
        'estado_pago', p.estado_pago,
        'tienda_ids', coalesce((
          select jsonb_agg(pt.tienda_id order by pt.creado_en)
          from public.pedidos_tienda pt where pt.pedido_id = p.id
        ), '[]'::jsonb)
      ) as r
      from public.pedidos p where p.id = ${pedidoId}::uuid
    `
  );
  if (!r) throw new AppError('No encontramos ese pedido', 404);
  return r;
}

async function cuentasDeTiendas(tiendaIds: string[]): Promise<CuentaMp[]> {
  if (!tiendaIds.length) return [];
  const filas = await prisma.$queryRaw<CuentaMp[]>`
    select tienda_id, mp_user_id, access_token_cifrado, refresh_token_cifrado, expira_en
    from public.cuentas_mp_tienda
    where tienda_id in (${Prisma.join(tiendaIds.map((id) => Prisma.sql`${id}::uuid`))})
  `;
  return filas;
}

async function renovarSiVence(cuenta: CuentaMp): Promise<string> {
  const margen = 24 * 60 * 60 * 1000;
  if (new Date(cuenta.expira_en).getTime() - Date.now() > margen) {
    return descifrarSecreto(cuenta.access_token_cifrado);
  }
  if (!mpOAuthConfigurado()) {
    return descifrarSecreto(cuenta.access_token_cifrado);
  }
  const body = new URLSearchParams({
    client_id: env.MP_CLIENT_ID!,
    client_secret: env.MP_CLIENT_SECRET!,
    grant_type: 'refresh_token',
    refresh_token: descifrarSecreto(cuenta.refresh_token_cifrado),
  });
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    message?: string;
  };
  if (!res.ok || !data.access_token || !data.refresh_token) {
    console.error('[mp] refresh token failed', res.status, data.message);
    return descifrarSecreto(cuenta.access_token_cifrado);
  }
  const expira = new Date(Date.now() + Math.max(60, data.expires_in ?? 0) * 1000);
  await ejecutar(
    prisma,
    Prisma.sql`select pkg_tiendas.vincular_mp(
      (select propietario_id from public.tiendas where id = ${cuenta.tienda_id}::uuid),
      ${cuenta.tienda_id}::uuid,
      ${cuenta.mp_user_id},
      ${cifrarSecreto(data.access_token)},
      ${cifrarSecreto(data.refresh_token)},
      ${expira}::timestamptz
    )`
  );
  return data.access_token;
}

/**
 * Elige el access token del cobrador:
 * - 1 tienda con cuenta MP real → token del comercio (plata va al vendedor)
 * - si no → MP_ACCESS_TOKEN de la plataforma (cobro centralizado; liquidación después)
 */
async function tokenCobrador(tiendaIds: string[]): Promise<string> {
  const cuentas = await cuentasDeTiendas(tiendaIds);
  const reales = cuentas.filter((c) => !c.mp_user_id.startsWith('PRUEBA-'));
  if (tiendaIds.length === 1 && reales.length === 1) {
    return renovarSiVence(reales[0]);
  }
  if (!env.MP_ACCESS_TOKEN?.trim()) {
    throw new AppError(
      'Falta MP_ACCESS_TOKEN en el servidor para cobrar pedidos (o vinculá Mercado Pago real en la única tienda del carrito).',
      503
    );
  }
  return env.MP_ACCESS_TOKEN.trim();
}

export async function crearPreferenciaPedido(pedidoId: string): Promise<{ init_point: string; sandbox_init_point?: string }> {
  const pedido = await pedidoParaPago(pedidoId);
  if (pedido.estado_pago !== 'pendiente') {
    throw new AppError('Este pedido ya no está esperando el pago', 409);
  }
  const total = Number(pedido.total);
  if (!(total > 0)) throw new AppError('El total del pedido no es válido', 400);

  const token = await tokenCobrador(pedido.tienda_ids.map(String));
  const web = env.WEB_ORIGIN.replace(/\/$/, '');
  const api = origenApi()?.replace(/\/$/, '') ?? null;
  const vuelta = `${web}/mis-compras/${pedido.id}`;

  const body: Record<string, unknown> = {
    items: [
      {
        id: pedido.id,
        title: `Pedido #${pedido.numero} · CompraLocal`,
        quantity: 1,
        currency_id: monedaMp(),
        unit_price: Math.round(total * 100) / 100,
      },
    ],
    external_reference: pedido.id,
    ...urlsVueltaPago(vuelta),
    statement_descriptor: 'COMPRALOCAL',
  };
  if (api) body.notification_url = `${api}/api/webhooks/mercadopago`;
  else console.warn('[mp] sin origen API público: Preference sin notification_url');

  return postPreference(token, body);
}

/**
 * Cobro del plan al dueño de la tienda (flujo B). Siempre con token de plataforma.
 * No activa la suscripción: eso lo hace el webhook con `cambiar_plan`.
 */
export async function crearPreferenciaPlan(input: {
  userId: string;
  tiendaId: string;
  planId: string;
  planNombre: string;
  monto: number;
}): Promise<{ init_point: string; sandbox_init_point?: string }> {
  const monto = Math.round(Number(input.monto) * 100) / 100;
  if (!(monto > 0)) throw new AppError('El precio del plan no es válido', 400);

  const token = tokenPlataforma();
  const web = env.WEB_ORIGIN.replace(/\/$/, '');
  const api = origenApi()?.replace(/\/$/, '') ?? null;
  const vuelta = `${web}/vendor/tiendas/${input.tiendaId}/plan`;

  const body: Record<string, unknown> = {
    items: [
      {
        id: input.planId,
        title: `Plan ${input.planNombre} · CompraLocal (31 días)`,
        quantity: 1,
        currency_id: monedaMp(),
        unit_price: monto,
      },
    ],
    external_reference: `${PREF_PLAN}${input.userId}:${input.tiendaId}:${input.planId}`,
    ...urlsVueltaPago(vuelta),
    statement_descriptor: 'COMPRALOCAL',
  };
  if (api) body.notification_url = `${api}/api/webhooks/mercadopago`;
  else console.warn('[mp] sin origen API público: Preference sin notification_url');

  return postPreference(token, body);
}

async function postPreference(
  token: string,
  body: Record<string, unknown>
): Promise<{ init_point: string; sandbox_init_point?: string }> {
  const res = await fetch(PREFERENCES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    init_point?: string;
    sandbox_init_point?: string;
    message?: string;
    error?: string;
  };
  if (!res.ok || !data.init_point) {
    console.error('[mp] preference failed', res.status, data);
    throw new AppError(
      data.message || data.error || 'No pudimos iniciar el pago con Mercado Pago. Probá de nuevo.',
      502
    );
  }
  // Credenciales nuevas (APP_USR prueba): suele funcionar mejor init_point + comprador de prueba.
  // MP_SANDBOX=true fuerza sandbox_init_point si MP lo devuelve.
  const sandboxFlag = /^(1|true|yes)$/i.test(env.MP_SANDBOX ?? '');
  const usarSandbox =
    Boolean(data.sandbox_init_point) && (sandboxFlag || env.NODE_ENV !== 'production');
  const url = usarSandbox ? data.sandbox_init_point! : data.init_point;
  console.info('[mp] preference ok', {
    sandbox: usarSandbox,
    moneda: (body.items as { currency_id?: string }[] | undefined)?.[0]?.currency_id,
    notification: Boolean(body.notification_url),
    url: url.slice(0, 80),
  });
  return { init_point: url, sandbox_init_point: data.sandbox_init_point };
}

export type PagoMp = {
  id: number | string;
  status: string;
  status_detail?: string;
  transaction_amount: number;
  external_reference?: string | null;
  [key: string]: unknown;
};

async function fetchPagoConToken(paymentId: string, token: string): Promise<PagoMp | null> {
  const res = await fetch(`${PAYMENTS_URL}/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const data = (await res.json().catch(() => ({}))) as PagoMp & { message?: string };
  if (!res.ok || data.id == null) return null;
  return data;
}

/**
 * Consulta el pago en MP (no confiar solo en el body del webhook).
 * Prueba token de plataforma y, si hace falta, tokens OAuth reales de tiendas
 * (cobro 1-tienda va a la cuenta del comercio).
 */
export async function obtenerPagoMp(paymentId: string, pedidoIdHint?: string): Promise<PagoMp> {
  if (env.MP_ACCESS_TOKEN?.trim()) {
    const pago = await fetchPagoConToken(paymentId, env.MP_ACCESS_TOKEN.trim());
    if (pago) return pago;
  }

  const candidatos: CuentaMp[] = [];
  if (pedidoIdHint) {
    try {
      const pedido = await pedidoParaPago(pedidoIdHint);
      candidatos.push(...(await cuentasDeTiendas(pedido.tienda_ids.map(String))));
    } catch {
      /* hint inválido: seguimos con todas */
    }
  }
  if (!candidatos.length) {
    const todas = await prisma.$queryRaw<CuentaMp[]>`
      select tienda_id, mp_user_id, access_token_cifrado, refresh_token_cifrado, expira_en
      from public.cuentas_mp_tienda
      where mp_user_id not like 'PRUEBA-%'
      order by actualizado_en desc nulls last
      limit 40
    `;
    candidatos.push(...todas);
  }

  for (const c of candidatos.filter((x) => !x.mp_user_id.startsWith('PRUEBA-'))) {
    try {
      const token = await renovarSiVence(c);
      const pago = await fetchPagoConToken(paymentId, token);
      if (pago) return pago;
    } catch {
      /* siguiente cuenta */
    }
  }

  throw new AppError(
    'No pudimos consultar el pago en Mercado Pago. Revisá MP_ACCESS_TOKEN o el vínculo MP de la tienda.',
    env.MP_ACCESS_TOKEN ? 502 : 503
  );
}

export async function aplicarPagoMp(pago: PagoMp) {
  const ref = pago.external_reference?.trim();
  if (!ref) {
    console.warn('[mp] pago sin external_reference', pago.id);
    return { ok: false as const, motivo: 'sin_referencia' };
  }

  if (ref.startsWith(PREF_PLAN)) {
    return aplicarPagoPlan(pago, ref);
  }

  const pedidoId = ref;
  const respuesta = JSON.stringify(pago);

  if (pago.status === 'approved') {
    try {
      await prisma.$queryRaw`
        select pedido_tienda_id, cancelada_sin_stock
        from public.confirmar_pago(
          ${pedidoId}::uuid,
          ${String(pago.id)},
          ${Number(pago.transaction_amount)},
          ${respuesta}::jsonb
        )`;
      return { ok: true as const, pedidoId, estado: 'aprobado' as const };
    } catch (e) {
      console.error('[mp] confirmar_pago', pedidoId, e);
      throw e;
    }
  }

  if (pago.status === 'rejected' || pago.status === 'cancelled') {
    await ejecutar(prisma, Prisma.sql`select public.rechazar_pago(${pedidoId}::uuid, ${respuesta}::jsonb)`);
    return { ok: true as const, pedidoId, estado: 'rechazado' as const };
  }

  // pending / in_process / etc.: no tocamos el pedido
  return { ok: true as const, pedidoId, estado: 'pendiente' as const };
}

async function aplicarPagoPlan(pago: PagoMp, ref: string) {
  const parsed = parseReferenciaPlan(ref);
  if (!parsed) {
    console.warn('[mp] referencia de plan inválida', ref);
    return { ok: false as const, motivo: 'ref_plan_invalida' };
  }

  if (pago.status === 'rejected' || pago.status === 'cancelled') {
    return { ok: true as const, tipo: 'plan' as const, ...parsed, estado: 'rechazado' as const };
  }
  if (pago.status !== 'approved') {
    return { ok: true as const, tipo: 'plan' as const, ...parsed, estado: 'pendiente' as const };
  }

  const mpId = String(pago.id);
  const ya = await llamar<boolean>(
    prisma,
    Prisma.sql`select exists (
      select 1 from public.pagos_suscripcion where mp_payment_id = ${mpId}
    ) as r`
  );
  if (ya) {
    return { ok: true as const, tipo: 'plan' as const, ...parsed, estado: 'aprobado' as const, idempotente: true };
  }

  const plan = await llamar<{ id: string; precio_mensual: number; nombre: string } | null>(
    prisma,
    Prisma.sql`select jsonb_build_object(
      'id', id, 'precio_mensual', precio_mensual, 'nombre', nombre
    ) as r from public.planes where id = ${parsed.planId}::uuid and activo`
  );
  if (!plan) throw new AppError('El plan del pago ya no está disponible', 404);

  const esperado = Math.round(Number(plan.precio_mensual) * 100) / 100;
  const cobrado = Math.round(Number(pago.transaction_amount) * 100) / 100;
  if (cobrado !== esperado) {
    console.error('[mp] monto plan distinto', { esperado, cobrado, mpId, ...parsed });
    throw new AppError('El monto del pago de plan no coincide con el precio', 409);
  }

  try {
    await ejecutar(
      prisma,
      Prisma.sql`select pkg_tiendas.cambiar_plan(
        ${parsed.userId}::uuid,
        ${parsed.tiendaId}::uuid,
        ${parsed.planId}::uuid,
        ${mpId}
      )`
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Ya tenía ese plan activo (reintento de webhook).
    if (/ya tiene el plan/i.test(msg)) {
      return { ok: true as const, tipo: 'plan' as const, ...parsed, estado: 'aprobado' as const, idempotente: true };
    }
    throw e;
  }

  return { ok: true as const, tipo: 'plan' as const, ...parsed, estado: 'aprobado' as const };
}
