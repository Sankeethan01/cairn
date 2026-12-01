import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"] },
      colors: { ink: "#14201b", paper: "#f7f5ef", moss: "#1f6b4f", clay: "#a4582a" },
    },
  },
  plugins: [],
} satisfies Config;
