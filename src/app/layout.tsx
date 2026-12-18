import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

export const metadata: Metadata = {
  title: 'Korpuy — Every share builds the bridge home',
  description:
    'Share one bill from home across relatives abroad using Circle Testnet USDC on Stellar and Fystack MPC custody.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FBF8F3] text-[#1C2421] selection:bg-[#D5E8DF]">
        {children}
      </body>
    </html>
  );
}
