import { useEffect } from "react";

const navigation = [
  { id: "overview", label: "Overview" },
  { id: "imports", label: "New Import" },
  { id: "history", label: "Saved History" },
  { id: "results", label: "Results" },
  { id: "exceptions", label: "Exceptions" },
  { id: "reports", label: "Reports" }
];

function NavIcon({ name, size = 20 }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true
  };

  const paths = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    imports: <><path d="M12 16V3m0 0L7 8m5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></>,
    history: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    results: <><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></>,
    exceptions: <><path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/></>,
    reports: <><path d="M4 20h16M7 16V9m5 7V4m5 12v-5"/></>,
    collapse: <><path d="M9 5 4 12l5 7M20 5v14"/></>,
    expand: <><path d="m15 5 5 7-5 7M4 5v14"/></>,
    close: <><path d="M18 6 6 18M6 6l12 12"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>
  };

  return <svg {...common}>{paths[name]}</svg>;
}

function NavButtons({ page, onNavigate, collapsed = false, exceptionCount }) {
  return (
    <nav className="mt-5 space-y-1" aria-label="Main navigation">
      {navigation.map((item) => (
        <button
          key={item.id}
          type="button"
          title={collapsed ? item.label : undefined}
          onClick={() => onNavigate(item.id)}
          aria-current={page === item.id ? "page" : undefined}
          className={`ml-nav-item group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold ${page === item.id ? "ml-nav-active" : ""} ${collapsed ? "justify-center" : ""}`}
        >
          <span className="flex w-6 shrink-0 items-center justify-center"><NavIcon name={item.id}/></span>
          {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
          {!collapsed && item.id === "exceptions" && exceptionCount > 0 && (
            <span className="ml-sidebar-count rounded-full px-2 py-0.5 text-xs">{exceptionCount}</span>
          )}
          {collapsed && item.id === "exceptions" && exceptionCount > 0 && (
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-400" aria-label={`${exceptionCount} exceptions`} />
          )}
        </button>
      ))}
    </nav>
  );
}

export default function Sidebar({ page, onNavigate, collapsed, onToggleCollapse, mobileOpen, onCloseMobile, exceptionCount }) {
  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event) {
      if (event.key === "Escape") onCloseMobile();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        className={`ml-sidebar sticky top-[73px] hidden h-[calc(100vh-73px)] shrink-0 flex-col border-r border-slate-200 px-3 py-6 lg:flex ${collapsed ? "w-[84px]" : "w-64"}`}
        style={{ transition: "width 260ms cubic-bezier(0.22, 1, 0.36, 1)" }}
      >
        <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}>
          {!collapsed && <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">Workspace</p>}
          <button type="button" onClick={onToggleCollapse} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="ml-nav-item rounded-lg p-2">
            <NavIcon name={collapsed ? "expand" : "collapse"} size={18}/>
          </button>
        </div>
        <NavButtons page={page} onNavigate={onNavigate} collapsed={collapsed} exceptionCount={exceptionCount}/>
        {!collapsed && (
          <div className="mt-auto rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-bold">Personal workspace</p>
            <p className="mt-2 text-xs leading-5 text-slate-500">Your reconciliation runs can be accessed from Saved History.</p>
          </div>
        )}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close navigation menu" onClick={onCloseMobile} className="ml-mobile-backdrop absolute inset-0 w-full bg-black/60" />
          <aside className="ml-sidebar ml-mobile-drawer absolute inset-y-0 left-0 flex w-[min(85vw,310px)] flex-col border-r border-slate-200 px-4 py-6 shadow-2xl" aria-label="Mobile workspace navigation">
            <div className="flex items-center justify-between px-2">
              <p className="text-sm font-bold">MatchLedger Menu</p>
              <button type="button" onClick={onCloseMobile} aria-label="Close menu" className="ml-nav-item rounded-lg p-2"><NavIcon name="close"/></button>
            </div>
            <NavButtons page={page} exceptionCount={exceptionCount} onNavigate={(id) => { onNavigate(id); onCloseMobile(); }} />
            <p className="mt-auto px-2 text-xs text-slate-500">Personal workspace · MatchLedger</p>
          </aside>
        </div>
      )}
    </>
  );
}

export { NavIcon };
