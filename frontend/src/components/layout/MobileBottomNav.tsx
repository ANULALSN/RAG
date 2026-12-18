import { BookOpen, HelpCircle, Home, MessageSquare } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useSubject } from "../../context/useSubject";

export default function MobileBottomNav() {
  const location = useLocation();
  const { findSubject } = useSubject();
  const subjectMatch = location.pathname.match(/^\/subjects\/([^/]+)(?:\/|$)/);
  const currentSubject = findSubject(subjectMatch?.[1]);

  const chatPath = currentSubject ? `/subjects/${currentSubject.numeric_id}/chat` : "/";
  const materialsPath = currentSubject ? `/subjects/${currentSubject.numeric_id}/knowledge` : "/";
  const quizPath = currentSubject ? `/subjects/${currentSubject.numeric_id}/quiz` : "/";

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center justify-center gap-1 transition-colors duration-150 ${
      isActive ? "text-sz-primary" : "text-sz-text-muted hover:text-sz-text-secondary"
    }`;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 flex h-16 border-t border-sz-border bg-sz-sidebar/95 backdrop-blur lg:hidden">
      <NavLink to="/" end className={navClass}>
        <Home size={18} strokeWidth={1.5} />
        <span className="text-[11px] font-medium">Subjects</span>
      </NavLink>

      <NavLink to={chatPath} className={navClass}>
        <MessageSquare size={18} strokeWidth={1.5} />
        <span className="text-[11px] font-medium">Chat</span>
      </NavLink>

      <NavLink to={materialsPath} className={navClass}>
        <BookOpen size={18} strokeWidth={1.5} />
        <span className="text-[11px] font-medium">Materials</span>
      </NavLink>

      <NavLink to={quizPath} className={navClass}>
        <HelpCircle size={18} strokeWidth={1.5} />
        <span className="text-[11px] font-medium">Quiz</span>
      </NavLink>
    </nav>
  );
}
