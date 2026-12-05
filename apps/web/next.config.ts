import { parseEnvironment } from "@terps/schemas";
import type { NextConfig } from "next";

parseEnvironment(process.env);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@terps/database", "@terps/market-data", "@terps/schemas", "@terps/telegram"],
};

export default nextConfig;
