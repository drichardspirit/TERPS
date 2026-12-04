import { parseEnvironment } from "@longtail/schemas";
import type { NextConfig } from "next";

parseEnvironment(process.env);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: [
    "@longtail/database",
    "@longtail/market-data",
    "@longtail/schemas",
    "@longtail/telegram",
  ],
};

export default nextConfig;
