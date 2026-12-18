import { Menu } from "lucide-react";
import { NavLink } from "react-router-dom";
import BrandWordmark from "../ui/BrandWordmark";

interface MobileHeaderProps {
  onOpenMenu: () => void;
}

export default function MobileHeader({ onOpenMenu }: MobileHeaderProps) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-sz-border bg-sz-sidebar px-4 lg:hidden">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open menu"
        className="sz-btn-press rounded-lg p-2 text-sz-text-secondary hover:bg-sz-surface-secondary hover:text-sz-text-primary"
      >
        <Menu size={20} strokeWidth={1.5} />
      </button>

      <NavLink to="/" aria-label="subZero Home" className="inline-flex items-center">
        <BrandWordmark size="sm" />
      </NavLink>

      <div className="w-9" aria-hidden="true" />
    </header>
  );
}
