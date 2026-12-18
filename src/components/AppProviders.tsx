'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';

import { PreviewStateProvider } from '@/components/PreviewStateContext';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <PreviewStateProvider>{children}</PreviewStateProvider>
    </MotionConfig>
  );
}
