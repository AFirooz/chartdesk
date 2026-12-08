import { defineConfig } from 'vitest/config';

// `make dev` passes BACKEND_PORT so both processes agree on it.
const backend = `http://127.0.0.1:${process.env.BACKEND_PORT ?? '8000'}`;

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: backend, ws: true } },
  },
});
