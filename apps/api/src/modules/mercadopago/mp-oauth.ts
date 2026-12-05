import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors/app-error.js';

const AUTH_URL = 'https://auth.mercadopago.com.ar/authorization';
const TOKEN_URL = 'https://api.mercadopago.com/oauth/token';

export type MpOAuthState = { tiendaId: string; userId: string; typ: 'mp_oauth' };

export function mpOAuthConfigurado() {
  return Boolean(env.MP_CLIENT_ID && env.MP_CLIENT_SECRET && env.MP_REDIRECT_URI);
}

export function firmarEstadoOAuth(tiendaId: string, userId: string) {
  const payload: MpOAuthState = { tiendaId, userId, typ: 'mp_oauth' };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '15m' });
}

export function leerEstadoOAuth(state: string): MpOAuthState {
  try {
    const p = jwt.verify(state, env.JWT_SECRET) as MpOAuthState;
    if (p.typ !== 'mp_oauth' || !p.tiendaId || !p.userId) throw new Error('state inválido');
    return p;
  } catch {
    throw new AppError('El enlace de Mercado Pago expiró o no es válido. Volvé a intentar vincular.', 400);
  }
}

/** URL a la que redirigimos al dueño para autorizar la app en su cuenta MP. */
export function urlAutorizacion(state: string) {
  if (!mpOAuthConfigurado()) {
    throw new AppError('Mercado Pago OAuth no está configurado en el servidor', 503);
  }
  const q = new URLSearchParams({
    client_id: env.MP_CLIENT_ID!,
    response_type: 'code',
    platform_id: 'mp',
    state,
    redirect_uri: env.MP_REDIRECT_URI!,
  });
  return `${AUTH_URL}?${q}`;
}

export interface TokenMp {
  access_token: string;
  refresh_token: string;
  user_id: number | string;
  expires_in: number;
  public_key?: string;
  scope?: string;
}

/** Intercambia el code del callback por access + refresh token del vendedor. */
export async function intercambiarCode(code: string): Promise<TokenMp> {
  if (!mpOAuthConfigurado()) {
    throw new AppError('Mercado Pago OAuth no está configurado en el servidor', 503);
  }
  const body = new URLSearchParams({
    client_id: env.MP_CLIENT_ID!,
    client_secret: env.MP_CLIENT_SECRET!,
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.MP_REDIRECT_URI!,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as TokenMp & { message?: string; error?: string };
  if (!res.ok || !data.access_token || !data.refresh_token || data.user_id == null) {
    const msg = data.message || data.error || `Mercado Pago respondió ${res.status}`;
    console.error('[mp-oauth] token exchange failed', res.status, msg);
    throw new AppError('No pudimos vincular Mercado Pago. Probá de nuevo en unos minutos.', 502);
  }
  return data;
}
