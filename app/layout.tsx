import type { Metadata, Viewport } from 'next';
import './globals.css';
import LocationProvider from '@/components/LocationProvider';
import AppRouter from '@/components/AppRouter';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Techythrone Academy — Attendance',
  description:
    'Attendance Management System with GPS verification, selfie check-in, leave management, task tracking, asset management, and role-based access control.',
  openGraph: {
    title: 'Techythrone Academy — Attendance',
    description:
      'Attendance Management System with GPS verification, selfie check-in, leave management, task tracking, asset management, and role-based access control.',
  },
  icons: {
    icon: '/assets/logo.png',
  },
};

export default function RootLayout({
  children: _children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning>
        <LocationProvider>
          <AppRouter />
        </LocationProvider>
      </body>
    </html>
  );
}
