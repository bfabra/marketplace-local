import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CompraLocal — Tu Comercio Local',
  description: 'CompraLocal — El marketplace de los comercios locales de San Juan. Comprá cerca, apoyá tu comunidad.',
  icons: {
    icon: [
      { url: '/brand/logos/Logo.svg', type: 'image/svg+xml' },
      { url: '/brand/logos/Logo.png', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#09305f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={manrope.variable}>
      <body>
        <div id="app">{children}</div>
        <div id="toast-container" />
      </body>
    </html>
  );
}

