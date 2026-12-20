import Nav from "./components/Nav";
import Shell from "./components/Shell";
import ToastProvider from "./components/Toast";
import "../templates/shared.css";
import "./globals.css";

export const metadata = {
  title: "Apple Music web",
};

export default function RootLayout({ children }) {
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
          <div className="stage">
            <div className="disc late" aria-hidden="true">
              <div className="vinyl">
                <div className="label" />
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
