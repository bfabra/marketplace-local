import { Router } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors/app-error.js';
import { StoresService } from '../stores/stores.service.js';
import { intercambiarCode, leerEstadoOAuth, mpOAuthConfigurado } from './mp-oauth.js';
import { aplicarPagoMp, obtenerPagoMp } from './mp-payments.js';

const router = Router();

/**
 * Callback OAuth de Mercado Pago (sin cookie de sesión: MP redirige el browser acá).
 * El `state` firmado trae tienda + dueño. Luego redirigimos al panel.
 */
router.get('/oauth/callback', async (req, res) => {
  const web = env.WEB_ORIGIN.replace(/\/$/, '');
  const fallo = (msg: string, tiendaId?: string) => {
    const q = new URLSearchParams({ mp: 'error', motivo: msg.slice(0, 120) });
    const dest = tiendaId ? `${web}/vendor/tiendas/${tiendaId}?${q}` : `${web}/vendor?${q}`;
    return res.redirect(dest);
  };

  if (!mpOAuthConfigurado()) {
    return fallo('OAuth de Mercado Pago no está configurado');
  }

  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const errorMp = typeof req.query.error === 'string' ? req.query.error : '';

  if (errorMp) {
    return fallo(errorMp === 'access_denied' ? 'Cancelaste la vinculación en Mercado Pago' : `Mercado Pago: ${errorMp}`);
  }
  if (!code || !state) {
    return fallo('Faltó el código de autorización de Mercado Pago');
  }

  let tiendaId: string | undefined;
  try {
    const { tiendaId: tid, userId } = leerEstadoOAuth(state);
    tiendaId = tid;
    const tokens = await intercambiarCode(code);
    await StoresService.guardarVinculoMp(userId, tid, tokens);
    return res.redirect(`${web}/vendor/tiendas/${tid}?mp=ok`);
  } catch (e) {
    const msg = e instanceof AppError ? e.message : 'No pudimos completar la vinculación';
    console.error('[mp-oauth/callback]', e);
    return fallo(msg, tiendaId);
  }
});

/**
 * Aviso de pago (IPN query o Webhooks JSON).
 * Siempre respondemos 200 rápido si el id es inválido; los errores de monto
 * se loguean para finanzas (el dinero pudo haber entrado).
 */
async function webhookPago(req: import('express').Request, res: import('express').Response) {
  try {
    const topic =
      (typeof req.query.topic === 'string' && req.query.topic) ||
      (typeof req.query.type === 'string' && req.query.type) ||
      (typeof req.body?.type === 'string' && req.body.type) ||
      (typeof req.body?.action === 'string' && String(req.body.action).split('.')[0]) ||
      '';

    const paymentId = String(
      req.query['data.id'] ||
        req.query.id ||
        req.body?.data?.id ||
        req.body?.id ||
        ''
    ).trim();

    const esPago = /payment/i.test(topic) || Boolean(req.body?.data?.id) || Boolean(req.query['data.id']);
    if (!paymentId || (!esPago && topic && !/payment/i.test(topic))) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const pedidoHint =
      (typeof req.body?.external_reference === 'string' && req.body.external_reference) ||
      (typeof req.query.external_reference === 'string' && req.query.external_reference) ||
      undefined;

    let pago;
    try {
      pago = await obtenerPagoMp(paymentId, pedidoHint || undefined);
    } catch (e) {
      console.error('[mp-webhook] get payment', paymentId, e);
      // 200 para que MP no reintente en loop ante config incompleta en local
      return res.status(200).json({ ok: false, error: 'consulta_pago' });
    }

    try {
      const r = await aplicarPagoMp(pago);
      return res.status(200).json(r);
    } catch (e) {
      // Monto distinto u otro error de negocio: no confirmar; avisar en logs.
      console.error('[mp-webhook] aplicar pago — revisar a mano (plata pudo entrar)', pago.id, pago.external_reference, e);
      return res.status(200).json({ ok: false, error: 'aplicar_pago' });
    }
  } catch (e) {
    console.error('[mp-webhook]', e);
    return res.status(200).json({ ok: false });
  }
}

router.post('/webhooks/pagos', webhookPago);
// Alias documentado en docs/MERCADO_PAGO.md y notification_url de Preferences
export const webhookMercadoPago = Router();
webhookMercadoPago.post('/', webhookPago);
webhookMercadoPago.get('/', webhookPago); // algunos paneles de MP hacen GET de prueba

export default router;
