import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import 'driver.js/dist/driver.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Luyện đề TOEIC',
  manifest: '/manifest.webmanifest',
  appleWebApp: { title: 'Luyện đề' },
  formatDetection: { telephone: false },
  icons: { icon: '/icon-192.png', apple: '/icon-180.png' },
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#170f11' }],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi"><body>{children}</body></html>;
}
