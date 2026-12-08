'use client';

const PASOS = ['Carrito', 'Entrega', 'Pago'] as const;

/** Stepper superior — maqueta docs/diseno #checkout (círculos 1·2·3). */
export function CheckoutSteps({
  actual,
  onSelect,
}: {
  /** 1 = Carrito, 2 = Entrega, 3 = Pago */
  actual: 1 | 2 | 3;
  onSelect?: (paso: 1 | 2 | 3) => void;
}) {
  return (
    <ol className="checkout-pasos" aria-label="Pasos de la compra">
      {PASOS.map((paso, i) => {
        const n = (i + 1) as 1 | 2 | 3;
        const activo = n === actual;
        const alcanzado = n <= actual;
        return (
          <li key={paso} className={activo ? 'is-actual' : alcanzado ? 'is-hecho' : undefined}>
            {i > 0 && (
              <span
                className={`checkout-pasos-linea${n <= actual ? ' is-activa' : ''}`}
                aria-hidden="true"
              />
            )}
            <button
              type="button"
              className="checkout-pasos-item"
              aria-current={activo ? 'step' : undefined}
              disabled={!onSelect || n > actual}
              onClick={() => onSelect?.(n)}
            >
              <span className="checkout-pasos-numero">{n}</span>
              <span className="checkout-pasos-nombre">{paso}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
