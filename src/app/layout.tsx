import type { Metadata, Viewport } from "next";
import "./globals.css";
import { DataToggle } from "@/components/data-toggle";
import { Header, MobileNav } from "@/components/header";
import { ListsProvider } from "@/components/lists";
import { ModeProvider } from "@/components/mode";
import { authMode } from "@/lib/auth/session";
import { MODE_SCRIPT } from "@/lib/mode";

export const metadata: Metadata = {
  // No title of its own: the research and day-trading pages render a <title> from what they show (tab, list,
  // stock), and a metadata title here would be a second one that Next re-applies over theirs after hydration.
  title: { absolute: "", template: "%s · Stock Scout" },
  description: "Find and understand stocks: a long-term quality score and short-term trading setups, explained for experts and beginners.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0c1018", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // MODE_SCRIPT marks <html> before React hydrates, so its attributes differ from the server's on purpose.
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
        <ModeProvider>
          <ListsProvider>
            <Header authOn={authMode() === "on"} />
            <main id="main-content" className="app-main" tabIndex={-1}>
              <div className="wrap">{children}</div>
            </main>
            <footer className="footer">
              <div className="wrap">
                Educational tool, not investment advice. Data from Yahoo Finance (unofficial) and, if configured, SEC EDGAR and Financial Modeling Prep; may be delayed or wrong.
                Scoring inspired by The Traveling Trader&apos;s TTT Score methodology; thresholds are this app&apos;s own.
              </div>
            </footer>
            <MobileNav />
            {process.env.NODE_ENV !== "production" && <DataToggle />}
          </ListsProvider>
        </ModeProvider>
      </body>
    </html>
  );
}
