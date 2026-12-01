import Link from 'next/link';

export default function NotFound() {
  return (
    <div style={{ padding: '60px 20px', textAlign: 'center', minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <h1 style={{ fontSize: '32px', fontWeight: 800, color: 'var(--primary)' }}>404</h1>
      <p style={{ color: 'var(--muted)', marginTop: '8px', marginBottom: '24px' }}>
        No pudimos encontrar la página que estás buscando.
      </p>
      <Link
        href="/"
        style={{
          background: 'var(--accent)',
          color: '#ffffff',
          padding: '10px 20px',
          borderRadius: '8px',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        Volver al inicio
      </Link>
    </div>
  );
}

