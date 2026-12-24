import { defineConfig } from "vitest/config";

export default defineConfig({

  
  // test: {
  //   include: ["src/**/*.test.ts"],
  //   exclude: ["dist/**", "node_modules/**"],
  // },

  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    testTimeout: 10000,
  },

  coverage: {
      enabled: true,
      reporter: ["text", "html"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
    },

});
