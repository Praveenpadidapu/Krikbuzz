import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        accent: "var(--accent)",
        danger: "var(--danger)",
        pitch: {
          950: "var(--page-bg)",
          900: "var(--card-bg)",
          850: "var(--surface-subtle)",
          800: "var(--surface-raised)",
          700: "var(--border-strong)",
        },
        turf: {
          300: "var(--accent)",
          400: "var(--accent)",
          500: "var(--primary)",
          600: "var(--primary-strong)",
        },



        
        surface: {
          DEFAULT: "var(--surface)",
          subtle: "var(--surface-2)",
          raised: "var(--surface-raised)",
        },
        ink: {
          DEFAULT: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },



        
      },
    },
  },
  plugins: [],
};

export default config;
