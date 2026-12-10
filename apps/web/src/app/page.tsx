import { TerminalApp } from "@/components/terminal-app";

type HomePageProps = {
  readonly searchParams: Promise<{ readonly research?: string | string[] }>;
};

export default async function HomePage({
  searchParams,
}: HomePageProps): Promise<React.JSX.Element> {
  const params = await searchParams;
  const value = typeof params.research === "string" ? params.research.trim() : "";
  const initialResearchQuery =
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) || /^DEMO-MINT-[A-Z0-9-]+$/i.test(value)
      ? value
      : undefined;
  return <TerminalApp {...(initialResearchQuery ? { initialResearchQuery } : {})} />;
}
