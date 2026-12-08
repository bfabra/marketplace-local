'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ApiError,
  api,
  type ProductoPublico,
  type ResultadosBusqueda,
  type TarjetaProducto,
  type TiendaPublica,
} from '@/lib/api-client';
import { useCart } from '@/hooks/use-cart';
import { useToast } from '@/hooks/use-toast';
import { formatPrice } from '@/lib/utils';
import { enlaceCategoria, obtenerCategorias } from '@/lib/catalogo';
import { BRAND_NAME } from '@/components/layout/logo';
import { Icon } from '@/components/ui/icon';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { FavoriteButton } from '@/components/ui/favorite-button';
import { MarketProductCard } from '@/components/catalog/market-product-card';
import { PageSkeleton } from '@/components/ui/skeleton';

type Variante = ProductoPublico['variantes'][number];
type Seleccion = Record<string, string>;

const coincide = (v: Variante, seleccion: Seleccion) =>
  Object.entries(seleccion).every(([atributoId, opcionId]) =>
    v.opciones.some((o) => o.atributo_id === atributoId && o.opcion_id === opcionId)
  );

const seleccionDe = (v: Variante | undefined): Seleccion =>
  Object.fromEntries((v?.opciones ?? []).map((o) => [o.atributo_id, o.opcion_id]));

function textoStock(stock: number) {
  if (stock === 0) return '✕ Sin stock';
  if (stock <= 3) return `⚠ Últimas ${stock === 1 ? 'unidad' : `${stock} unidades`}`;
  return '✓ En stock';
}

/**
 * Detalle de producto — maqueta docs/diseno #product.
 * Página dedicada: compra, reseñas (solo con compra verificada), más de la tienda y misma categoría.
 */
export default function PublicProductPage({ params }: { params: { slug: string; producto: string } }) {
  const tiendaSlug = params.slug;
  const productoSlug = decodeURIComponent(params.producto);
  const [producto, setProducto] = useState<ProductoPublico | null>(null);
  const [tienda, setTienda] = useState<TiendaPublica | null>(null);
  const [mismaCategoria, setMismaCategoria] = useState<TarjetaProducto[]>([]);
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [foto, setFoto] = useState(0);
  const [cantidad, setCantidad] = useState(1);
  const [agregando, setAgregando] = useState(false);
  const [errorCarrito, setErrorCarrito] = useState<string | null>(null);
  const { agregar } = useCart();
  const toast = useToast();

  useEffect(() => {
    setProducto(null);
    setError(null);
    setFoto(0);
    setCantidad(1);
    let vivo = true;
    api<ProductoPublico>(
      `/catalog/tiendas/${encodeURIComponent(tiendaSlug)}/productos/${encodeURIComponent(productoSlug)}`
    )
      .then((p) => {
        if (!vivo) return;
        setProducto(p);
        setSeleccion(seleccionDe(p.variantes.find((v) => v.stock > 0) ?? p.variantes[0]));
        document.title = `${p.nombre} · ${BRAND_NAME}`;
      })
      .catch((e) => {
        if (vivo) setError(e instanceof ApiError ? e.message : 'Error inesperado');
      });
    return () => {
      vivo = false;
    };
  }, [tiendaSlug, productoSlug]);

  useEffect(() => {
    if (!producto) return;
    let vivo = true;
    setMismaCategoria([]);
    setCategoriaId(null);

    api<TiendaPublica>(`/catalog/tiendas/${encodeURIComponent(tiendaSlug)}`)
      .then((t) => {
        if (vivo) setTienda(t);
      })
      .catch(() => {
        if (vivo) setTienda(null);
      });

    // Misma categoría: filtrar por id (no por texto q), como en la maqueta #product.
    obtenerCategorias()
      .then((cats) => {
        if (!vivo) return null;
        const cat = cats.find((c) => c.nombre === producto.categoria) ?? null;
        setCategoriaId(cat?.id ?? null);
        if (!cat) {
          setMismaCategoria([]);
          return null;
        }
        return api<ResultadosBusqueda>(
          `/catalog/buscar?categoria=${encodeURIComponent(cat.id)}&orden=relevancia&pagina=1`
        );
      })
      .then((r) => {
        if (!vivo || !r) return;
        setMismaCategoria(r.productos.filter((x) => x.id !== producto.id).slice(0, 8));
      })
      .catch(() => {
        if (vivo) {
          setCategoriaId(null);
          setMismaCategoria([]);
        }
      });

    return () => {
      vivo = false;
    };
  }, [producto, tiendaSlug]);

  const variante = producto?.variantes.find(
    (v) => coincide(v, seleccion) && v.opciones.length === Object.keys(seleccion).length
  );

  function elegir(atributoId: string, opcionId: string) {
    const deseada = { ...seleccion, [atributoId]: opcionId };
    const exacta = producto!.variantes.find((v) => coincide(v, deseada));
    const alternativa = producto!.variantes.find((v) => coincide(v, { [atributoId]: opcionId }));
    setSeleccion(exacta ? deseada : seleccionDe(alternativa));
    setCantidad(1);
    setErrorCarrito(null);
  }

  async function agregarAlCarrito(irCheckout = false) {
    if (!variante) return;
    setAgregando(true);
    setErrorCarrito(null);
    try {
      await agregar(variante.id, cantidad);
      if (irCheckout) {
        window.location.href = '/checkout';
        return;
      }
      toast({
        titulo: `Agregaste ${cantidad} ${cantidad === 1 ? 'unidad' : 'unidades'} al carrito`,
        texto: producto?.nombre,
        accion: { href: '/carrito', label: 'Ver carrito' },
      });
      setCantidad(1);
    } catch (e) {
      setErrorCarrito(e instanceof ApiError ? e.message : 'Error inesperado');
    } finally {
      setAgregando(false);
    }
  }

  if (error) {
    return (
      <div className="market-container market-page">
        <div className="market-empty">
          <i>
            <Icon name="bag" size={28} />
          </i>
          <h2>Este producto no está disponible</h2>
          <p>{error}. Puede que se haya agotado o que la tienda lo haya pausado.</p>
          <Link href={`/tiendas/${tiendaSlug}`}>Volver a la tienda</Link>
        </div>
      </div>
    );
  }

  if (!producto) return <PageSkeleton />;

  const imagen = producto.imagenes[foto] ?? producto.imagenes[0];
  const oferta =
    variante?.precio_oferta !== null &&
    variante?.precio_oferta !== undefined &&
    variante.precio_oferta < variante.precio;
  const precio = variante ? (oferta ? variante.precio_oferta! : variante.precio) : null;
  const pct =
    oferta && variante ? Math.round((1 - variante.precio_oferta! / variante.precio) * 100) : null;
  const deLaTienda = (tienda?.productos ?? []).filter((p) => p.id !== producto.id).slice(0, 8);

  return (
    <div className="market-container market-page product-page">
      <nav className="product-breadcrumb" aria-label="Navegación">
        <Link href="/">Volver</Link>
        <span aria-hidden="true">|</span>
        <Link href="/">Inicio</Link>
        <span aria-hidden="true">›</span>
        <Link href={`/buscar?q=${encodeURIComponent(producto.categoria)}`}>{producto.categoria}</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{producto.nombre}</span>
      </nav>

      <div className="product-detail">
        <div className="product-detail-main">
          <div className="galeria-marco">
            {imagen ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="galeria-principal" src={imagen.url} alt={imagen.alt ?? producto.nombre} />
            ) : (
              <div className="galeria-principal product-img-vacia" aria-hidden="true">
                <Icon name="image" size={48} strokeWidth={1.25} />
              </div>
            )}
          </div>
          {producto.imagenes.length > 1 && (
            <div className="galeria-miniaturas">
              {producto.imagenes.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  aria-pressed={i === foto}
                  aria-label={`Ver foto ${i + 1}`}
                  onClick={() => setFoto(i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" />
                </button>
              ))}
            </div>
          )}

          {(producto.ficha.length > 0 || producto.tienda.localidad) && (
            <section className="product-bloque">
              <h3>Características del producto</h3>
              <ul className="product-caracteristicas">
                <li>Cantidad: 1 unidad.</li>
                <li>Comercio certificado de {producto.tienda.localidad || 'San Juan'}.</li>
                <li>Envío a domicilio: un solo costo por dirección en San Juan.</li>
                <li>Garantía directa del vendedor.</li>
                {producto.ficha.map((f) =>
                  f.valor ? (
                    <li key={f.nombre}>
                      <strong>{f.nombre}:</strong> {f.valor}
                    </li>
                  ) : null
                )}
              </ul>
            </section>
          )}

          {producto.descripcion && (
            <section className="product-bloque">
              <h3>Descripción</h3>
              <p className="product-descripcion">{producto.descripcion}</p>
            </section>
          )}

          <section className="product-reviews-section" aria-labelledby="titulo-reseñas">
            <div className="product-reviews-cabecera">
              <div>
                <span>Opiniones reales de la comunidad</span>
                <h2 id="titulo-reseñas">Opiniones y reseñas de compradores</h2>
              </div>
            </div>
            <div className="product-reviews-vacio">
              <span className="product-reviews-vacio-icon" aria-hidden="true">
                <Icon name="star" size={28} />
              </span>
              <h3>Este producto todavía no tiene reseñas</h3>
              <p>
                Este producto todavía no tiene reseñas. Cuando los compradores compartan sus
                experiencias, aparecerán aquí.
              </p>
            </div>

            {/* Formulario maqueta #product — deshabilitado hasta compra verificada */}
            <div className="product-review-form-card">
              <div className="product-review-form-cabecera">
                <div>
                  <h3>Dejá tu opinión sobre este producto</h3>
                  <p>Compartí tu experiencia con otros compradores locales de San Juan.</p>
                </div>
                <span className="product-review-badge">1 opinión por compra</span>
              </div>

              <div className="product-review-campo">
                <label>Tu calificación (1 a 5 estrellas)</label>
                <div className="product-review-estrellas" role="group" aria-label="Calificación">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" disabled title={`${n} estrellas`} aria-label={`${n} estrellas`}>
                      ★
                    </button>
                  ))}
                  <span>Seleccioná las estrellas que merece el producto</span>
                </div>
              </div>

              <div className="product-review-campo">
                <label htmlFor="product-review-texto">Tu opinión</label>
                <textarea
                  id="product-review-texto"
                  disabled
                  placeholder="Contá qué te pareció la calidad del producto, el tamaño, los detalles o cómo te sirvió…"
                  rows={4}
                />
              </div>

              <div className="product-review-adjuntos">
                <button type="button" disabled>
                  <Icon name="image" size={15} />
                  Adjuntar fotos (hasta 5)
                </button>
                <button type="button" disabled>
                  <Icon name="camera" size={15} />
                  Adjuntar video (máx 30 seg)
                </button>
              </div>

              <div className="product-review-verificacion">
                <Icon name="lock" size={16} />
                <p>
                  <strong>Compra verificada obligatoria:</strong> Para asegurar opiniones 100%
                  auténticas, solo los usuarios con pedidos efectivamente entregados o retirados de
                  este producto pueden calificar. La publicación se habilitará automáticamente cuando
                  corresponda una compra verificada.
                </p>
              </div>

              <button type="button" className="product-review-publicar" disabled>
                Publicar reseña (Deshabilitado sin compra verificada)
              </button>
            </div>
          </section>
        </div>

        <aside className="compra">
          <div className="compra-panel">
            <div className="compra-cabecera">
              <span className="compra-meta">{producto.categoria}</span>
              <div className="compra-titulo-fila">
                <h1>{producto.nombre}</h1>
                <FavoriteButton productoId={producto.id} nombre={producto.nombre} />
              </div>
            </div>

            <div className="product-price-block">
              <span className="product-price-main">
                {precio === null ? 'Elegí una combinación' : formatPrice(precio)}
              </span>
              {oferta && variante && <del>{formatPrice(variante.precio)}</del>}
              {pct != null && <span className="product-price-discount">−{pct}% OFF</span>}
            </div>

            {variante && (
              <p className={`product-stock${variante.stock === 0 ? ' agotado' : variante.stock <= 3 ? ' poco' : ''}`}>
                {textoStock(variante.stock)}
              </p>
            )}

            <div className="product-envio-banner">
              <strong>Envío a domicilio</strong>
              <p>Un solo costo por dirección en San Juan.</p>
            </div>

            {producto.opcionesVariante.length > 0 && (
              <div className="product-variantes">
                {producto.opcionesVariante.map((a) => (
                  <div key={a.id} className="product-variante" role="group" aria-label={a.nombre}>
                    <p className="product-variante-label">
                      {a.nombre}
                      {seleccion[a.id] && (
                        <span>: {a.opciones.find((o) => o.id === seleccion[a.id])?.valor}</span>
                      )}
                    </p>
                    <div className="chips">
                      {a.opciones.map((o) => {
                        const disponible = producto.variantes.some((v) =>
                          coincide(v, { ...seleccion, [a.id]: o.id })
                        );
                        return (
                          <button
                            key={o.id}
                            type="button"
                            className={`chip${disponible ? '' : ' chip-tenue'}`}
                            aria-pressed={seleccion[a.id] === o.id}
                            onClick={() => elegir(a.id, o.id)}
                          >
                            {o.valor}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {variante && variante.stock > 0 && (
              <div className="product-cantidad">
                <p className="product-variante-label">Cantidad</p>
                <QuantityStepper
                  size="sm"
                  valor={cantidad}
                  max={variante.stock}
                  onChange={setCantidad}
                  disabled={agregando}
                />
              </div>
            )}

            <div className="compra-acciones">
              <button
                type="button"
                className="market-primary-button"
                onClick={() => agregarAlCarrito(true)}
                disabled={!variante || variante.stock === 0 || agregando}
              >
                {agregando ? 'Preparando…' : 'Comprar ahora'}
              </button>
              <button
                type="button"
                className="btn-secundario-compra"
                onClick={() => agregarAlCarrito(false)}
                disabled={!variante || variante.stock === 0 || agregando}
              >
                {agregando ? 'Agregando…' : 'Agregar al carrito'}
              </button>
            </div>
            {errorCarrito && (
              <p className="market-aviso" role="alert">
                {errorCarrito}{' '}
                {errorCarrito.includes('carrito') && <Link href="/carrito">Ver carrito</Link>}
              </p>
            )}

            <div className="compra-vendedor">
              <span>Vendido por</span>
              <Link href={`/tiendas/${producto.tienda.slug}`}>{producto.tienda.nombre}</Link>
              <small>{producto.tienda.localidad}</small>
              <div className="compra-vendedor-prestigio" title="Comercio nuevo o sin valoraciones aún">
                <span aria-hidden="true">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Icon key={i} name="star" size={14} />
                  ))}
                </span>
                <span>Sin valoraciones</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {deLaTienda.length > 0 && (
        <section className="market-section product-relacionados" aria-labelledby="titulo-misma-tienda">
          <div className="market-section-heading">
            <div>
              <span>DEL MISMO COMERCIO</span>
              <h2 id="titulo-misma-tienda">Más productos de {producto.tienda.nombre}</h2>
            </div>
            <Link href={`/tiendas/${producto.tienda.slug}`}>
              Ver tienda <Icon name="chevron-right" size={15} />
            </Link>
          </div>
          <div className="product-grid">
            {deLaTienda.map((p) => (
              <MarketProductCard key={p.id} producto={p} tiendaSlug={producto.tienda.slug} />
            ))}
          </div>
        </section>
      )}

      {mismaCategoria.length > 0 && (
        <section className="market-section product-relacionados" aria-labelledby="titulo-misma-cat">
          <div className="market-section-heading">
            <div>
              <span>MISMA CATEGORÍA</span>
              <h2 id="titulo-misma-cat">Productos relacionados en {producto.categoria}</h2>
            </div>
            {categoriaId && (
              <Link href={enlaceCategoria(categoriaId)}>
                Ver categoría <Icon name="chevron-right" size={15} />
              </Link>
            )}
          </div>
          <div className="product-grid">
            {mismaCategoria.map((p) => (
              <MarketProductCard
                key={p.id}
                producto={p}
                tiendaSlug={p.tienda?.slug ?? producto.tienda.slug}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
