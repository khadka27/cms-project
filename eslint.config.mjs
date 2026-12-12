import nextConfig from "eslint-config-next";

const eslintConfig = [
  {
    ignores: ["ecosystem.config.cjs", "storage/**"],
  },
  ...nextConfig,
  {
    files: ["**/*.{js,jsx,ts,tsx,mjs}"],
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react/no-unescaped-entities": "off",
    },
  },
];

export default eslintConfig;
