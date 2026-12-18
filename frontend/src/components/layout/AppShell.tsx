import { useState } from "react";
import { X } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useSubject } from "../../context/useSubject";
import BrandWordmark from "../ui/BrandWordmark";
import MobileBottomNav from "./MobileBottomNav";
import MobileHeader from "./MobileHeader";
import Sidebar from "./Sidebar";

interface AppShellProps {
  children: React.ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  const { subjects, isLoading, error } = useSubject();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-sz-background text-sz-text-primary lg:flex-row">
      <Sidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <MobileHeader onOpenMenu={() => setMobileMenuOpen(true)} />

        <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">
          {children}
        </main>
      </div>

      <MobileBottomNav />

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="sz-modal-backdrop absolute inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />

          <div className="sz-drawer-panel relative flex h-full w-72 flex-col border-r border-sz-border bg-sz-sidebar p-5">
            <div className="flex items-center justify-between">
              <NavLink
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="subZero Home"
              >
                <BrandWordmark size="sm" />
              </NavLink>

              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="sz-btn-press rounded-md p-1.5 text-sz-text-muted hover:bg-sz-surface-secondary hover:text-sz-text-primary"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <nav className="mt-6 flex-1 space-y-0.5 overflow-y-auto">
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-sz-text-muted">
                Subjects
              </p>
              {isLoading && (
                <p className="px-2.5 py-2 text-xs text-sz-text-muted">Loading subjects...</p>
              )}
              {!isLoading && error && (
                <p className="px-2.5 py-2 text-xs text-sz-danger">{error}</p>
              )}
              {subjects.map((subject) => (
                <NavLink
                  key={subject.id}
                  to={`/subjects/${subject.numeric_id}`}
                  title={subject.name}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center rounded-lg px-2.5 py-2 text-sm font-medium transition-colors duration-150 ${
                      isActive
                        ? "bg-sz-surface-secondary text-sz-text-primary"
                        : "text-sz-text-secondary hover:bg-sz-surface hover:text-sz-text-primary"
                    }`
                  }
                >
                  <span className="truncate">{subject.name}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
