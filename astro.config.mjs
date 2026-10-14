import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

// https://astro.build/config
export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	site: 'https://agungperkasaborepile.com',
	build: {
		format: 'directory'
	}
});
