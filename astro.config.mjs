import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

// SITE_URL / BASE_PATH let the same code serve a preview under /builditlikeap/
// and the real domain at /.
export default defineConfig({
  site: process.env.SITE_URL || 'https://www.builditlikeap.com',
  base: process.env.BASE_PATH || '/',
  integrations: [react()],
  // the globe used to live at /globe; it is the Works page now
  redirects: { '/globe': (process.env.BASE_PATH || '').replace(/\/$/, '') + '/works' },
});
