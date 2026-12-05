/**
 * FloatingTabBar — Inset floating pill navigation bar with 5 tabs.
 * Active tab uses solid lime (#C9F25A) pill with #10130A icon & text.
 */

import {
  Home,
  Calendar,
  SlidersHorizontal,
  FileCheck,
  Settings,
} from "lucide-react";

export type ActiveTab =
  | "dashboard"
  | "schedule"
  | "simulator"
  | "dutyleave"
  | "settings";

interface FloatingTabBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  catchUpCount?: number;
  pendingDLCount?: number;
}

const TABS: Array<{
  id: ActiveTab;
  label: string;
  Icon: typeof Home;
}> = [
  { id: "dashboard", label: "Dashboard", Icon: Home },
  { id: "schedule", label: "Schedule", Icon: Calendar },
  { id: "simulator", label: "Simulator", Icon: SlidersHorizontal },
  { id: "dutyleave", label: "Duty leave", Icon: FileCheck },
  { id: "settings", label: "Settings", Icon: Settings },
];

export function FloatingTabBar({
  activeTab,
  onSelectTab,
  catchUpCount = 0,
  pendingDLCount = 0,
}: FloatingTabBarProps) {
  return (
    <div
      className="fixed inset-x-0 z-30 pointer-events-none px-4"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto max-w-[468px] mx-auto grid grid-cols-5 items-center p-1.5 rounded-full backdrop-blur-md"
        style={{
          backgroundColor: "var(--bg-tab-bar)",
          border: "1px solid var(--border-hairline)",
        }}
      >
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const badgeCount =
            id === "schedule"
              ? catchUpCount
              : id === "dutyleave"
              ? pendingDLCount
              : 0;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 rounded-full py-2 px-1 transition-colors"
              style={{
                minHeight: "48px",
                backgroundColor: isActive ? "var(--accent-lime)" : "transparent",
                color: isActive ? "var(--text-on-lime)" : "var(--text-secondary)",
              }}
            >
              <div className="relative flex items-center justify-center">
                <Icon size={20} strokeWidth={1.75} />
                {badgeCount > 0 && !isActive && (
                  <span
                    aria-label={`${badgeCount} pending`}
                    className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full"
                    style={{
                      backgroundColor:
                        id === "schedule"
                          ? "var(--color-warning)"
                          : "var(--text-main)",
                    }}
                  />
                )}
              </div>
              <span
                className="text-[11px] font-medium leading-tight truncate max-w-full"
                style={{ fontWeight: isActive ? 600 : 500 }}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
