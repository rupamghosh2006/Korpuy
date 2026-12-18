import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['pg', '@stellar/stellar-sdk', '@fystack/sdk', '@neon/config', '@neon/env', 'jiti'],
  turbopack: {
    root: process.cwd(),
  },
  webpack: (config) => {
    // Prevent Webpack from walking up past the workspace into user-home parent node_modules.
    config.resolve = config.resolve ?? {};
    config.resolve.modules = [path.resolve(process.cwd(), 'node_modules')];
    return config;
  },
};

export default nextConfig;
