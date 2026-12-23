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
      },
      fontFamily: {
        sans: [
          "'Noto Sans Bengali'",
          "'Hind Siliguri'",
          "system-ui",
          "-apple-system",
          "Segoe UI",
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
