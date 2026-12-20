import type { Metadata } from "next";
import type { ReactNode } from "react";
import Nav from "./components/Nav";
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
          <div className="relative flex min-h-screen flex-col overflow-clip">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[calc(clamp(200px,32vw,380px)*-0.22)] right-[calc(clamp(200px,32vw,380px)*-0.3)] z-0 aspect-square w-[clamp(200px,32vw,380px)] rounded-full shadow-[0_30px_60px_rgba(5,8,60,0.45)]"
            >
              <div className="absolute inset-0 grid animate-[spin_9s_linear_infinite] place-items-center rounded-full bg-[repeating-radial-gradient(circle_at_center,#0b1030_0_2px,#161d5c_3px_4px)]">
                <div className="relative grid aspect-square w-[34%] place-items-center rounded-full bg-lemon after:block after:aspect-square after:w-[9%] after:rounded-full after:bg-blue" />
              </div>
            </div>
            <Nav />
            <Shell>{children}</Shell>
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
