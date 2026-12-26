import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        su: {
          purple: "#5b21b6",
          dark: "#4c1d95",
          light: "#ede9fe",
          gold: "#d4af37",
        },
        sidebar: "#1E293B",
        primary: {
          DEFAULT: "#2563EB",
          dark: "#1D4ED8",
          light: "#DBEAFE",
        },
        page: "#F1F5F9",
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
      },
      boxShadow: {
        gloss: "inset 0 1px 0 rgba(255,255,255,.55), 0 8px 20px rgba(0,0,0,.18)",
        card: "0 2px 10px rgba(0,0,0,.08)",
      },
    },
  },
  plugins: [],
};

export default config;
