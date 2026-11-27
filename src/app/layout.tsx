import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'memojix · Memoji API',
  description:
    'Generate, organize, and serve memoji-style avatars through a simple API.',
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
