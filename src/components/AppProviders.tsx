'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';

import { PreviewStateProvider } from '@/components/PreviewStateContext';
import { ThemeProvider } from '@/components/ThemeToggle';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <PreviewStateProvider>{children}</PreviewStateProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
