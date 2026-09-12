import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";

export const AppShell = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-screen overflow-hidden">
    <a href="#main-content" className="skip-link">Skip to main content</a>
    <Sidebar />
    <div className="flex min-w-0 flex-1 flex-col">
      <Topbar />
      <main id="main-content" className="flex-1 overflow-auto bg-page-background p-4 sm:p-6">
        {children}
      </main>
    </div>
  </div>
);
