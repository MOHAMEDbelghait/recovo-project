import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Recovo — Bad Debt Collection Portal",
  description: "Portal for managing bad-payer accounts and collections.",
};

const LOCALE_INIT_SCRIPT = `
(function () {
  try {
    var raw = window.localStorage.getItem("portal:locale");
    var locale = raw === "fr" || raw === "en" ? raw : "en";
    document.documentElement.lang = locale;
    document.documentElement.dir = "ltr";
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: LOCALE_INIT_SCRIPT }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
