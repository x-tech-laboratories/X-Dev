// X-App's test preset, with X-Dev's coverage floor, which only rises.

import { defineConfig, mergeConfig } from "vitest/config";
import { vitest_config } from "@x-tech-laboratories/x-app/config/vitest";

export default mergeConfig(
  vitest_config(),
  defineConfig({
    test: {
      coverage: {
        thresholds: {
          lines: 92,
          statements: 89,
          functions: 87,
          branches: 82,
        },
      },
    },
  }),
);
