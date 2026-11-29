import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import { ThemeToggle } from "@/components/theme-toggle";
import { GlassBootstrap } from "@/components/glass-bootstrap";
import "./globals.css";

export const metadata: Metadata = {
  title: "A-Game",
  description:
    "A-Game: open-source NUS module planner with prerequisite checking and degree-requirement tracking.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <Providers>
          <GlassBootstrap />
          {children}
          <ThemeToggle />
        </Providers>
      </body>
    </html>
  );
}
