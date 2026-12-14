"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

type TelegramTheme = Partial<
  Record<
    | "bg_color"
    | "secondary_bg_color"
    | "text_color"
    | "hint_color"
    | "link_color"
    | "button_color"
    | "button_text_color"
    | "section_bg_color"
    | "accent_text_color"
    | "destructive_text_color",
    string
  >
>;

type TelegramWebApp = {
  initData: string;
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  themeParams: TelegramTheme;
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  onEvent(eventType: string, eventHandler: () => void): void;
  offEvent(eventType: string, eventHandler: () => void): void;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

type MiniAppContextValue = { isTelegram: boolean; initData: string | null };
const MiniAppContext = createContext<MiniAppContextValue>({ isTelegram: false, initData: null });

function syncTheme(webApp: TelegramWebApp): void {
  const themeEntries: Array<[keyof TelegramTheme, string]> = [
    ["bg_color", "--tg-theme-bg-color"],
    ["secondary_bg_color", "--tg-theme-secondary-bg-color"],
    ["text_color", "--tg-theme-text-color"],
    ["hint_color", "--tg-theme-hint-color"],
    ["link_color", "--tg-theme-link-color"],
    ["button_color", "--tg-theme-button-color"],
    ["button_text_color", "--tg-theme-button-text-color"],
    ["section_bg_color", "--tg-theme-section-bg-color"],
    ["accent_text_color", "--tg-theme-accent-text-color"],
    ["destructive_text_color", "--tg-theme-destructive-text-color"],
  ];
  for (const [key, variable] of themeEntries) {
    const value = webApp.themeParams[key];
    if (value) document.documentElement.style.setProperty(variable, value);
  }
  document.documentElement.dataset.telegramColorScheme = webApp.colorScheme;
  document.documentElement.dataset.telegramPlatform = webApp.platform;
}

export function MiniAppProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [miniApp, setMiniApp] = useState<MiniAppContextValue>({
    isTelegram: false,
    initData: null,
  });

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp) return;

    webApp.ready();
    webApp.expand();
    webApp.setHeaderColor?.("#ffffff");
    webApp.setBackgroundColor?.("#f5faf8");
    syncTheme(webApp);
    setMiniApp({ isTelegram: true, initData: webApp.initData || null });

    const onThemeChanged = (): void => syncTheme(webApp);
    webApp.onEvent("themeChanged", onThemeChanged);
    return () => webApp.offEvent("themeChanged", onThemeChanged);
  }, []);

  const value = useMemo(() => miniApp, [miniApp]);
  return <MiniAppContext.Provider value={value}>{children}</MiniAppContext.Provider>;
}

export function useMiniApp(): MiniAppContextValue {
  return useContext(MiniAppContext);
}
