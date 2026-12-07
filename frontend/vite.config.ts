import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const configDir = path.dirname(fileURLToPath(import.meta.url));

function contentTypeFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.js') return 'text/javascript; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.wasm') return 'application/wasm';
  return 'application/octet-stream';
}

function dwgdxfWasmPlugin(): Plugin {
  const packageDistDir = path.dirname(require.resolve('dwgdxf'));
  const wasmDir = path.resolve(packageDistDir, 'wasm');
  const publicPath = '/vendor/dwgdxf/wasm';

  return {
    name: 'dms-dwgdxf-wasm-assets',
    configureServer(server) {
      server.middlewares.use(publicPath, (request, response, next) => {
        const requestPath = decodeURIComponent((request.url ?? '').split('?')[0]).replace(
          /^\/+/,
          '',
        );
        const filePath = path.resolve(wasmDir, requestPath);
        if (!filePath.startsWith(`${wasmDir}${path.sep}`) && filePath !== wasmDir) {
          response.statusCode = 403;
          response.end('Forbidden');
          return;
        }

        fs.stat(filePath, (error, stats) => {
          if (error || !stats.isFile()) {
            next();
            return;
          }
          response.setHeader('Content-Type', contentTypeFor(filePath));
          response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          fs.createReadStream(filePath).pipe(response);
        });
      });
    },
    writeBundle() {
      const targetDir = path.resolve(configDir, 'dist', publicPath.replace(/^\//, ''));
      fs.rmSync(targetDir, { recursive: true, force: true });
      fs.cpSync(wasmDir, targetDir, { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), dwgdxfWasmPlugin()],
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/@xeokit/xeokit-sdk')) {
            return 'xeokit-sdk';
          }
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['@xeokit/xeokit-sdk', '@xeokit/xeokit-sdk/dist/xeokit-sdk.es.js'],
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
});
