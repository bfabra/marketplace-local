import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { detalleTienda } from '@marketplace/contratos';
import { ejecutar, llamar, prisma, withUser } from '../../config/db.js';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors/app-error.js';
import { conContrato } from '../../common/utils/contrato.js';
import { borrarImagen, conUrlPerfil, guardarImagen, urlImagen } from '../../common/utils/images.js';
import { slugify } from '../../common/utils/slug.js';
import { cifrarSecreto } from '../../common/utils/crypto-secreto.js';
import {
  firmarEstadoOAuth,
  mpOAuthConfigurado,
  type TokenMp,
  urlAutorizacion,
} from '../mercadopago/mp-oauth.js';
import { crearPreferenciaPlan, mpPagosConfigurado } from '../mercadopago/mp-payments.js';
import { CreateStoreInput, UpdateStoreInput } from './stores.schema.js';

const NO_ENCONTRADA = 'No encontramos esa tienda o no tenés acceso a ella';

export type TipoImagen = 'portada' | 'logo';
const MP_PRUEBA = 'PRUEBA-';

/** Teléfonos y ubicación en el mapa; solo manda lo que vino en el pedido. */
async function guardarContacto(
  tx: Prisma.TransactionClient,
  storeId: string,
  { telefonos, ubicacion }: Pick<UpdateStoreInput, 'telefonos' | 'ubicacion'>
) {
  const cambios = {
    ...(telefonos !== undefined && { telefonos }),
    ...(ubicacion !== undefined && { ubicacion }),
  };
  if (Object.keys(cambios).length === 0) return;
  await ejecutar(tx, Prisma.sql`select pkg_tiendas.guardar_contacto(${storeId}::uuid, ${JSON.stringify(cambios)}::jsonb)`);
}

export class StoresService {
  /**
   * La tienda nace "pendiente" y con el Plan Gratuito. La base pone al usuario como
   * dueño y rechaza una segunda tienda gratis del mismo dueño.
   */
  static async create(userId: string, data: CreateStoreInput) {
    const { telefonos, ubicacion, ...datos } = data;
    const id = await withUser(userId, async (tx) => {
      const nueva = await llamar<string>(
        tx,
        Prisma.sql`select pkg_tiendas.crear(${JSON.stringify(datos)}::jsonb, ${slugify(datos.nombre)}) as r`
      );
      await guardarContacto(tx, nueva, { telefonos, ubicacion });
      return nueva;
    });
    return StoresService.detail(userId, id);
  }

  /** Datos de la tienda para su panel, con lo que el usuario puede hacer en ella. */
  static async detail(userId: string, storeId: string) {
    const tienda = await withUser(userId, (tx) =>
      llamar<unknown>(tx, Prisma.sql`select pkg_tiendas.detalle(${storeId}::uuid) as r`)
    );
    if (!tienda) throw new AppError(NO_ENCONTRADA, 404);

    return {
      ...conUrlPerfil(conContrato(detalleTienda, 'pkg_tiendas.detalle', tienda)),
      mpPruebaDisponible: env.NODE_ENV !== 'production',
      mpOAuthDisponible: mpOAuthConfigurado(),
    };
  }

  /**
   * Arma la URL de autorización OAuth de Mercado Pago para el dueño de la tienda.
   * El browser va a MP y vuelve al callback del API.
   */
  static async iniciarOAuthMp(userId: string, storeId: string) {
    if (!mpOAuthConfigurado()) {
      throw new AppError('Mercado Pago OAuth no está configurado. Pedile al equipo las variables MP_*.', 503);
    }
    const tienda = await StoresService.detail(userId, storeId);
    if (!tienda.esDuenio) {
      throw new AppError('Solo el dueño puede vincular Mercado Pago', 403);
    }
    const state = firmarEstadoOAuth(storeId, userId);
    return { url: urlAutorizacion(state) };
  }

  /** Guarda tokens reales (ya cifrados) tras el callback OAuth. */
  static async guardarVinculoMp(userId: string, storeId: string, tokens: TokenMp) {
    const access = cifrarSecreto(tokens.access_token);
    const refresh = cifrarSecreto(tokens.refresh_token);
    const expira = new Date(Date.now() + Math.max(60, Number(tokens.expires_in) || 0) * 1000);
    await ejecutar(
      prisma,
      Prisma.sql`select pkg_tiendas.vincular_mp(
        ${userId}::uuid,
        ${storeId}::uuid,
        ${String(tokens.user_id)},
        ${access},
        ${refresh},
        ${expira}::timestamptz
      )`
    );
  }

  /** Cambia la portada o el logo (sin archivo, la quita) y borra el archivo anterior. */
  static async changeImage(userId: string, storeId: string, tipo: TipoImagen, file?: Express.Multer.File) {
    // Se valida antes de escribir el archivo; cambiar_imagen vuelve a validar.
    const { permisos } = await StoresService.detail(userId, storeId);
    if (!permisos.includes('configuracion.editar')) {
      throw new AppError('No tenés permiso para modificar los datos de esta tienda', 403);
    }
    const ruta = file ? await guardarImagen(storeId, file, 'perfil') : null;
    try {
      const anterior = await withUser(userId, (tx) =>
        llamar<string | null>(tx, Prisma.sql`select pkg_tiendas.cambiar_imagen(${storeId}::uuid, ${tipo}, ${ruta}) as r`)
      );
      if (anterior) await borrarImagen(anterior);
    } catch (error) {
      if (ruta) await borrarImagen(ruta);
      throw error;
    }
    return StoresService.detail(userId, storeId);
  }

  /** Dueño archiva (elimina del panel) una sucursal si le queda otra vigente. */
  static async archive(userId: string, storeId: string) {
    await withUser(userId, (tx) =>
      ejecutar(tx, Prisma.sql`select pkg_tiendas.archivar(${storeId}::uuid)`)
    );
  }

  static async update(userId: string, storeId: string, data: UpdateStoreInput) {
    const { telefonos, ubicacion, ...datos } = data;
    await withUser(userId, async (tx) => {
      await ejecutar(tx, Prisma.sql`select pkg_tiendas.actualizar(${storeId}::uuid, ${JSON.stringify(datos)}::jsonb)`);
      await guardarContacto(tx, storeId, { telefonos, ubicacion });
    });
    return StoresService.detail(userId, storeId);
  }

  /**
   * Solo en desarrollo: simula la vinculación con Mercado Pago, que la base exige
   * para activar una tienda. En producción esto lo hace el OAuth de Mercado Pago.
   */
  static async linkTestMercadoPago(userId: string, storeId: string) {
    if (env.NODE_ENV === 'production') throw new AppError('No disponible', 404);

    await ejecutar(prisma, Prisma.sql`select pkg_tiendas.vincular_mp_prueba(${userId}::uuid, ${storeId}::uuid)`);
    return StoresService.detail(userId, storeId);
  }

  /** Seguidores de la tienda (total + listado); solo miembros. */
  static followers(userId: string, storeId: string) {
    return withUser(userId, (tx) => llamar(tx, Prisma.sql`select pkg_tiendas.seguidores(${storeId}::uuid) as r`));
  }

  /** Productos de la tienda guardados en favoritos por clientes. */
  static async favoritedProducts(userId: string, storeId: string) {
    const r = await withUser(userId, (tx) =>
      llamar<{
        total: number;
        productos: { id: string; nombre: string; slug: string; imagen: string | null; precio: number | null; veces: number }[];
      }>(tx, Prisma.sql`select pkg_tiendas.productos_en_favoritos(${storeId}::uuid) as r`)
    );
    return {
      total: r.total,
      productos: r.productos.map((p) => ({ ...p, imagen: p.imagen ? urlImagen(p.imagen) : null })),
    };
  }

  static plans(userId: string, storeId: string) {
    return withUser(userId, (tx) => llamar(tx, Prisma.sql`select pkg_tiendas.planes(${storeId}::uuid) as r`));
  }

  /**
   * Plan gratis → activa al instante.
   * Plan pago + Mercado Pago → Preference; el webhook llama `cambiar_plan`.
   * Transferencia / sin MP en desarrollo → simula pago aprobado.
   */
  static async changePlan(
    userId: string,
    storeId: string,
    planId: string,
    metodo: 'mercadopago' | 'transferencia' = 'mercadopago'
  ) {
    const { planes } = (await StoresService.plans(userId, storeId)) as {
      planes: { id: string; precio_mensual: number; nombre: string }[];
    };
    const plan = planes.find((p) => p.id === planId);
    if (!plan) throw new AppError('Ese plan no está disponible', 404);

    if (!(plan.precio_mensual > 0)) {
      await ejecutar(
        prisma,
        Prisma.sql`select pkg_tiendas.cambiar_plan(${userId}::uuid, ${storeId}::uuid, ${planId}::uuid, ${null})`
      );
      return StoresService.detail(userId, storeId);
    }

    // Transferencia: solo comprobante simulado en desarrollo.
    if (metodo === 'transferencia') {
      if (env.NODE_ENV === 'production') {
        throw new AppError('La transferencia bancaria todavía no está disponible. Pagá con Mercado Pago.', 501);
      }
      const pagoMp = `${MP_PRUEBA}${randomUUID()}`;
      await ejecutar(
        prisma,
        Prisma.sql`select pkg_tiendas.cambiar_plan(${userId}::uuid, ${storeId}::uuid, ${planId}::uuid, ${pagoMp})`
      );
      return StoresService.detail(userId, storeId);
    }

    if (mpPagosConfigurado()) {
      const { init_point } = await crearPreferenciaPlan({
        userId,
        tiendaId: storeId,
        planId,
        planNombre: plan.nombre,
        monto: plan.precio_mensual,
      });
      return { pago: init_point };
    }

    if (env.NODE_ENV === 'production') {
      throw new AppError('El pago de planes con Mercado Pago todavía no está disponible', 501);
    }

    const pagoMp = `${MP_PRUEBA}${randomUUID()}`;
    await ejecutar(
      prisma,
      Prisma.sql`select pkg_tiendas.cambiar_plan(${userId}::uuid, ${storeId}::uuid, ${planId}::uuid, ${pagoMp})`
    );
    return StoresService.detail(userId, storeId);
  }
}
