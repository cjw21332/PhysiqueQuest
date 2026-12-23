import { defineConfig } from '@playwright/test';
import onboarding from './playwright.onboarding.config.mjs';

export default defineConfig({ ...onboarding, testMatch: 'admin-console.spec.mjs', use: { ...onboarding.use, viewport: { width: 1280, height: 860 } } });
