import type { Metadata, Viewport } from "next";
import "@fontsource-variable/cormorant/wght.css";
import "@fontsource-variable/cormorant/wght-italic.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./globals.css";
import { site } from "@/content/site";

export const metadata: Metadata = {
  title: `${site.name} | Portfolio`,
  description: site.tagline,
};

export const viewport: Viewport = {
  themeColor: "#E6E6E3",
};

/**
 * Runs before first paint and decides whether the intro plays:
 * first visit -> "play"; seen before, or reduced motion -> "skip".
 * Add ?intro to the address to force it to play again.
 */
const introGate = `(function(){try{
var d=document.documentElement,q=location.search;
var force=/[?&]intro\\b/.test(q);
var seen=localStorage.getItem("intro-seen");
var calm=matchMedia("(prefers-reduced-motion: reduce)").matches;
d.dataset.intro=(force||(!seen&&!calm))?"play":"skip";
}catch(e){document.documentElement.dataset.intro="skip";}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: introGate }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
