import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';

const producerOrigin = (
  process.env.PRODUCER_ORIGIN || 'http://127.0.0.1:4341'
).replace(/\/+$/, '');

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: 'rsc_analytics',
      filename: 'remoteEntry.js',
      dts: false,
      exposes: {
        './RevenueCard': './src/client/expose-entry.ts',
      },
      shared: {
        react: { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
        'react-dom/client': { singleton: true, requiredVersion: '^19.0.0' },
      },
    }),
  ],
  source: {
    entry: {
      index: './src/client/noop.ts',
    },
    define: {
      'process.env.PRODUCER_ORIGIN': JSON.stringify(producerOrigin),
    },
  },
  output: {
    distPath: { root: 'dist-client' },
    assetPrefix: `${producerOrigin}/`,
    cleanDistPath: true,
  },
  tools: {
    rspack: {
      optimization: {
        moduleIds: 'named',
        chunkIds: 'named',
        concatenateModules: false,
      },
    },
  },
});
