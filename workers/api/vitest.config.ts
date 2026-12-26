import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-plugin';

// The same aliases as wrangler.toml [alias].
const path = (file: string) => new URL(file, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replaceAll('%20', ' ');
export default defineConfig({
  resolve: { alias: { 'backend-scanner': path('../../backend/src/foodscan/edge-scanner.ts'), 'backend-analytics': path('../../backend/src/analytics/queries.ts'), '@nestjs/common': path('./src/foodscan/nest-shim.ts'), '@nestjs/config': path('./src/foodscan/nest-shim.ts') } },
  plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.toml' } })],
});
