import { defineConfig } from '@playwright/test';
import onboarding from './playwright.onboarding.config.mjs';

export default defineConfig({
  ...onboarding,
  testMatch: ['coach-dark.spec.mjs', 'coach-plan.spec.mjs', 'coach-route.spec.mjs', 'coach-programs.spec.mjs', 'exercise-library.spec.mjs', 'pose-tracking.spec.mjs', 'camera-readiness.spec.mjs'],
  use: {
    ...onboarding.use,
    launchOptions: { ...onboarding.use.launchOptions, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
});
