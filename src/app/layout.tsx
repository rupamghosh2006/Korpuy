import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import type { ReactNode } from 'react';

import { AppProviders } from '@/components/AppProviders';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-fraunces',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://korpuy.vercel.app'),
  title: 'Korpuy — Every share builds the bridge home',
  description:
    'Share one bill back home across relatives abroad. Pay your share calmly in digital dollars (USDC) on Stellar testnet.',
  icons: {
    icon: '/logo.png',
    shortcut: '/logo.png',
    apple: '/logo.png',
  },
  openGraph: {
    title: 'Korpuy — Every share builds the bridge home',
    description:
      'Share one bill back home across relatives abroad. Pay your share calmly in digital dollars (USDC) on Stellar testnet.',
    images: [
      {
        url: '/logo.png',
        width: 976,
        height: 976,
        alt: 'Korpuy bridge logo',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Korpuy — Every share builds the bridge home',
    description:
      'Share one bill back home across relatives abroad. Pay your share calmly in digital dollars (USDC) on Stellar testnet.',
    images: ['/logo.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FAF6EF',
};

const THEME_INIT_SCRIPT = `(function(){try{if(localStorage.getItem('korpuy_theme')==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${fraunces.variable} ${inter.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[#FAF6EF] text-[#1B2433] selection:bg-[#E6F4F5] selection:text-[#1B2433] dark:bg-[#121821] dark:text-[#F3EFE6] dark:selection:bg-[#13353D] dark:selection:text-[#F3EFE6]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
