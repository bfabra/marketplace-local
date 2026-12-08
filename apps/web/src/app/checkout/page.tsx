'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, api, type Checkout, type Direccion } from '@/lib/api-client';
import { useCart } from '@/hooks/use-cart';
import { formatPrice } from '@/lib/utils';
import { PRODUCT_NAME } from '@/components/layout/logo';
import { Alert } from '@/components/ui/alert';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/empty-state';
import { PageSkeleton } from '@/components/ui/skeleton';
import { AddressForm } from '@/components/forms/address-form';
import { CheckoutSteps } from '@/components/checkout/checkout-steps';

const textoDireccion = (d: Direccion) =>
  `${d.calle} ${d.numero}${d.piso_depto ? `, ${d.piso_depto}` : ''}, ${d.localidad.nombre}${
    d.localidad.provincia ? `, ${d.localidad.provincia}` : ''
  }`;

const elegirDireccion = (lista: Direccion[]) =>
  (lista.find((d) => d.es_principal && d.costo_envio !== null) ?? lista.find((d) => d.costo_envio !== null))
    ?.id ?? null;

type Paso = 1 | 2 | 3;
type MetodoPago = 'mercado-pago' | 'transferencia';

/**
 * Checkout — maqueta docs/diseno #checkout (wizard Carrito → Entrega → Pago).
 * Solo envío a domicilio. Formas de pago: Mercado Pago y Transferencia (UI).
 */
export default function CheckoutPage() {
  const router = useRouter();
  const { listo, recargar } = useCart();
  const [datos, setDatos] = useState<Checkout | null>(null);
  const [paso, setPaso] = useState<Paso>(1);
  const [direccionId, setDireccionId] = useState<string | null>(null);
  const [nuevaDireccion, setNuevaDireccion] = useState(false);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('mercado-pago');
  const [error, setError] = useState<string | null>(null);
  const [pagando, setPagando] = useState(false);
  const cargado = useRef(false);

  useEffect(() => {
    if (!listo || cargado.current) return;
    cargado.current = true;
    api<Checkout>('/orders/checkout')
      .then((d) => {
        setDatos(d);
        setDireccionId(elegirDireccion(d.direcciones));
        setNuevaDireccion(d.direcciones.length === 0);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Error inesperado'));
  }, [listo]);

  if (error && !datos) {
    return (
      <div className="market-container market-page checkout-page">
        <Alert>{error}</Alert>
      </div>
    );
  }
  if (!datos) return <PageSkeleton />;

  const { carrito, direcciones } = datos;
  if (carrito.tiendas.length === 0) {
    return (
      <div className="market-container market-page checkout-page">
        <EmptyState
          icono="cart"
          titulo="No tenés productos para comprar"
          acciones={
            <Link href="/tiendas" className="market-primary-button">
              Explorar tiendas
            </Link>
          }
        >
          Agregá productos de tus comercios locales favoritos antes de pasar por el checkout.
        </EmptyState>
      </div>
    );
  }

  const direccion = direcciones.find((d) => d.id === direccionId);
  const costoEnvio = direccion?.costo_envio ?? null;
  const entregaOk = costoEnvio !== null && !!direccionId;
  const puedePagar = carrito.listo && entregaOk && paso === 3 && !pagando;
  const nTiendas = carrito.tiendas.length;
  const total = carrito.subtotal + (costoEnvio ?? 0);
  const etiquetaMp = datos.pagoSimulado ? 'Mercado Pago (Simulado)' : 'Mercado Pago';

  function irAEntrega() {
    setPaso(2);
  }

  function irAPago() {
    if (!direccionId) {
      setError('Elegí o cargá una dirección de entrega en San Juan.');
      return;
    }
    if (costoEnvio === null) {
      setError(
        'Todavía no hay envío a esa localidad. Probá Capital u otra localidad con tarifa activa.'
      );
      return;
    }
    setError(null);
    setPaso(3);
  }

  async function pagar() {
    if (!direccionId || !puedePagar) return;
    if (metodoPago === 'transferencia') {
      setError(
        'La transferencia bancaria todavía no está habilitada para pedidos. Elegí Mercado Pago para pagar online.'
      );
      return;
    }
    setPagando(true);
    setError(null);
    try {
      const pedido = await api<{ id: string; pago: string }>('/orders', {
        method: 'POST',
        body: { direccion_id: direccionId, tiendas_retiro: [] },
      });
      recargar();
      router.push(pedido.pago);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error inesperado');
      setPagando(false);
    }
  }

  return (
    <div className="market-container market-page checkout-page">
      <nav className="checkout-breadcrumb" aria-label="Navegación">
        <Link href="/">Inicio</Link>
        <span aria-hidden="true">›</span>
        <Link href="/carrito">Carrito</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">Finalizar Compra</span>
      </nav>

      <CheckoutSteps actual={paso} onSelect={setPaso} />

      <div className="checkout-heading">
        <h1>Finalizar Compra</h1>
        <p>Completá los pasos de entrega y pago en San Juan.</p>
      </div>

      {!carrito.listo && (
        <Alert>
          Algunos productos cambiaron de stock o ya no están a la venta.{' '}
          <Link href="/carrito">Revisá el carrito</Link>.
        </Alert>
      )}

      <div className="checkout-layout">
        <div className="checkout-main">
          {/* 1. Carrito */}
          <section
            className={`checkout-card${paso === 1 ? ' is-activa' : ''}`}
            aria-labelledby="titulo-carrito"
          >
            <div className="checkout-card-cabecera">
              <h2 id="titulo-carrito">1. Revisión de Productos en el Carrito</h2>
              <Link href="/carrito">Modificar carrito ›</Link>
            </div>
            <div className="checkout-revisar-tiendas">
              {carrito.tiendas.map((t) => (
                <div key={t.id} className="checkout-revisar-tienda">
                  <strong>
                    <Icon name="store" size={14} /> {t.nombre}
                  </strong>
                  {t.items.map((i) => (
                    <div key={i.variante_id}>
                      <span>
                        {i.cantidad}x {i.nombre}
                        {i.variante ? ` (${i.variante})` : ''}
                      </span>
                      <span>{formatPrice(i.precio * i.cantidad)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {paso === 1 && (
              <button type="button" className="market-primary-button checkout-continuar" onClick={irAEntrega}>
                Continuar a Datos de Entrega ›
              </button>
            )}
          </section>

          {/* 2. Entrega */}
          <section
            className={`checkout-card${paso < 2 ? ' is-bloqueada' : ''}${paso === 2 ? ' is-activa' : ''}`}
            aria-labelledby="titulo-direccion"
            aria-disabled={paso < 2}
          >
            <h2 id="titulo-direccion">2. Dirección de Entrega en San Juan</h2>

            <div className="checkout-radios" role="radiogroup" aria-labelledby="titulo-direccion">
              {direcciones.map((d) => (
                <label
                  key={d.id}
                  className={`checkout-radio${direccionId === d.id && !nuevaDireccion ? ' is-on' : ''}${
                    d.costo_envio === null ? ' is-off' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery-opt"
                    checked={direccionId === d.id && !nuevaDireccion}
                    disabled={paso < 2 || d.costo_envio === null}
                    onChange={() => {
                      setDireccionId(d.id);
                      setNuevaDireccion(false);
                      setError(null);
                    }}
                  />
                  <span>
                    <strong>
                      {d.es_principal || d === direcciones[0]
                        ? 'Dirección guardada en tu perfil'
                        : d.alias ?? 'Dirección guardada'}
                    </strong>
                    <small>{textoDireccion(d)}</small>
                    {d.costo_envio === null && (
                      <em className="field-error">Todavía no hacemos envíos a esta localidad</em>
                    )}
                  </span>
                </label>
              ))}

              <label className={`checkout-radio${nuevaDireccion ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="delivery-opt"
                  checked={nuevaDireccion || direcciones.length === 0}
                  disabled={paso < 2}
                  onChange={() => {
                    setNuevaDireccion(true);
                    setDireccionId(null);
                  }}
                />
                <span>
                  <strong>+ Agregar otra dirección de entrega</strong>
                  <small>Indicá una ubicación alternativa para este pedido en San Juan.</small>
                </span>
              </label>
            </div>

            {paso >= 2 && (nuevaDireccion || direcciones.length === 0) && (
              <AddressForm
                existentes={direcciones.map((d) => d.id)}
                onCancel={direcciones.length ? () => setNuevaDireccion(false) : undefined}
                onSaved={(lista, nueva) => {
                  setDatos({ ...datos, direcciones: lista });
                  setDireccionId(nueva && nueva.costo_envio !== null ? nueva.id : elegirDireccion(lista));
                  setNuevaDireccion(false);
                  setError(null);
                }}
              />
            )}

            {paso === 2 && (
              <button type="button" className="market-primary-button checkout-continuar" onClick={irAPago}>
                Continuar a Forma de Pago ›
              </button>
            )}
          </section>

          {/* 3. Pago */}
          <section
            className={`checkout-card${paso < 3 ? ' is-bloqueada' : ''}${paso === 3 ? ' is-activa' : ''}`}
            aria-labelledby="titulo-pago"
            aria-disabled={paso < 3}
          >
            <h2 id="titulo-pago">3. Forma de Pago</h2>

            {nTiendas > 1 && (
              <p className="checkout-aviso-multi">
                <strong>Compra multi-tienda ({nTiendas} comercios):</strong> Se procesará mediante
                pasarela unificada para simplificar la acreditación.
              </p>
            )}

            <div className="checkout-radios">
              <label className={`checkout-radio${metodoPago === 'mercado-pago' ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="pay-method"
                  checked={metodoPago === 'mercado-pago'}
                  disabled={paso < 3}
                  onChange={() => {
                    setMetodoPago('mercado-pago');
                    setError(null);
                  }}
                />
                <span>
                  <strong>{etiquetaMp}</strong>
                  <small>Tarjetas de débito, crédito o dinero en cuenta</small>
                </span>
              </label>

              <label className={`checkout-radio${metodoPago === 'transferencia' ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="pay-method"
                  checked={metodoPago === 'transferencia'}
                  disabled={paso < 3}
                  onChange={() => {
                    setMetodoPago('transferencia');
                    setError(null);
                  }}
                />
                <span>
                  <strong>Transferencia Bancaria</strong>
                  <small>Alias / CBU directo del comercio en San Juan</small>
                </span>
              </label>
            </div>
          </section>
        </div>

        <aside className="checkout-resumen" aria-label="Resumen de la compra">
          <h2>Resumen del pedido</h2>

          <div className="checkout-resumen-fila">
            <span>Subtotal productos</span>
            <strong>{formatPrice(carrito.subtotal)}</strong>
          </div>
          <div className="checkout-resumen-fila">
            <span>
              Envío ({nTiendas} {nTiendas === 1 ? 'tienda' : 'tiendas'})
            </span>
            <strong>
              {costoEnvio === null ? (
                <span className="muted">—</span>
              ) : costoEnvio === 0 ? (
                'Sin costo'
              ) : (
                formatPrice(costoEnvio)
              )}
            </strong>
          </div>
          <div className="checkout-resumen-total">
            <span>Total a abonar</span>
            <strong>{formatPrice(total)}</strong>
          </div>

          {error && <Alert>{error}</Alert>}

          {paso === 3 && puedePagar ? (
            <button type="button" className="market-primary-button checkout-pagar" onClick={pagar} disabled={pagando}>
              {pagando ? (
                <>
                  <span className="spinner" /> Preparando el pago…
                </>
              ) : (
                <>✓ Confirmar y Pagar</>
              )}
            </button>
          ) : (
            <button type="button" className="checkout-pagar-bloqueado" disabled>
              <Icon name="lock" size={15} /> Completá los pasos 1 y 2
            </button>
          )}

          <Link href="/carrito" className="checkout-volver">
            ← Volver al carrito
          </Link>

          <p className="checkout-seguro">
            <Icon name="lock" size={12} /> Operación segura · {PRODUCT_NAME} San Juan
          </p>
        </aside>
      </div>
    </div>
  );
}
