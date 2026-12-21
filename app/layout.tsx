import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "./components/Nav";
import { PlayerProvider } from "./components/Player";
import PlayerBar from "./components/PlayerBar";
import Shell from "./components/Shell";
import ToastProvider from "./components/Toast";
import "./globals.css";

export const metadata: Metadata = {
  title: "Apple Music web",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,500..800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ToastProvider>
          <PlayerProvider>
            <div className="flex min-h-screen">
              <Nav />
              <div className="flex min-w-0 flex-1 flex-col">
                <Shell>{children}</Shell>
              </div>
            </div>
            <PlayerBar />
          </PlayerProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
