import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        binus: {
          navy: "#1D4ED8",
          "navy-dark": "#1E40AF",
          "navy-soft": "#EFF6FF",
          "sport-blue": "#0284C7",
          orange: "#F59E0B",
          "orange-dark": "#B45309",
          "orange-soft": "#FFFBEB",
        },
        surface: {
          DEFAULT: "#F8FAFC",
          card: "#FFFFFF",
          muted: "#F1F5F9",
          border: "#E2E8F0",
        },
      },
      fontFamily: {
        sans: ['"Segoe UI"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"Cascadia Mono"', '"Consolas"', "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
