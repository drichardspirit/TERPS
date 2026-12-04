import { parseEnvironment } from "@longtail/schemas";
import type { NextConfig } from "next";

parseEnvironment(process.env);

const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
