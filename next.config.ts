import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // importar clientes aceita CSV de até 1 MB; o padrão de 1 MB não deixa folga para o resto do envio
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
