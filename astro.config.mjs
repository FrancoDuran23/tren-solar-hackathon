// @ts-check
import process from 'node:process';
import { defineConfig, envField } from 'astro/config';
import node from '@astrojs/node';
import vercel from '@astrojs/vercel';
import react from '@astrojs/react';
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite';

// `@astrojs/vercel` has no `astro preview` server. Playwright sets E2E_PREVIEW=1
// so the same source builds with the Node adapter and can be served locally.
// A normal `npm run build` (this unset) still targets Vercel.
const e2ePreview = process.env.E2E_PREVIEW === '1';

export default defineConfig({
  adapter: e2ePreview ? node({ mode: 'standalone' }) : vercel(),
  integrations: [react()],
  vite: { plugins: [wgslVitePlugin()] },
  env: {
    schema: {
      ENTREGA_WEBHOOK_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      DATABASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      BETTER_AUTH_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      BETTER_AUTH_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_CLIENT_ID: envField.string({ context: 'server', access: 'secret', optional: true }),
      GOOGLE_CLIENT_SECRET: envField.string({
        context: 'server',
        access: 'secret',
        optional: true,
      }),
      ADMIN_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
});
