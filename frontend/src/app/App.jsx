import { useEffect, useMemo, useRef, useState } from "react";
import ImportWizard from "../features/imports/ImportWizard.jsx";
import ExceptionReview from "../features/exceptions/ExceptionReview.jsx";
import ReportsPanel from "../features/reports/ReportsPanel.jsx";
import Sidebar, { NavIcon } from "../features/navigations/Sidebar.jsx";
import SavedHistory from "../features/history/SavedHistory.jsx";

const statusLabels = {
  MATCHED: "Matched",
  NO_CONFIRMED_PAYMENT: "No confirmed payment",
  PAYMENT_PENDING: "Payment pending",
  AMOUNT_MISMATCH: "Amount mismatch",
  MULTIPLE_PAYMENTS: "Multiple payments",
  DUPLICATE_TRANSACTION: "Duplicate transaction",
  DUPLICATE_REGISTRATION: "Duplicate registration",
  UNLINKED_PAYMENT: "Unlinked payment"
};

const statusStyles = {
  MATCHED: "bg-emerald-100 text-emerald-800",
  NO_CONFIRMED_PAYMENT: "bg-amber-100 text-amber-800",
  PAYMENT_PENDING: "bg-yellow-100 text-yellow-800",
  AMOUNT_MISMATCH: "bg-orange-100 text-orange-800",
  MULTIPLE_PAYMENTS: "bg-red-100 text-red-800",
  DUPLICATE_TRANSACTION: "bg-red-100 text-red-800",
  DUPLICATE_REGISTRATION: "bg-red-100 text-red-800",
  UNLINKED_PAYMENT: "bg-rose-100 text-rose-800"
};
const accents = [
  { id: "emerald", label: "Emerald", color: "#10b981" },
  { id: "violet", label: "Violet", color: "#8b5cf6" },
  { id: "cyan", label: "Cyan", color: "#06b6d4" }
];




function readPreference(key, fallback, allowed) {
  try {
    const saved = localStorage.getItem(key);
    if (allowed.includes(saved)) return saved;
  } catch {
    // Storage may be unavailable.
  }

  return fallback;
}

function initialTheme() {
  const systemTheme = window.matchMedia?.(
    "(prefers-color-scheme: dark)"
  ).matches
    ? "dark"
    : "light";

  return readPreference(
    "matchledger-theme",
    systemTheme,
    ["light", "dark"]
  );
}

function initialAccent() {
  return readPreference(
    "matchledger-accent",
    "emerald",
    accents.map((item) => item.id)
  );
}

function scrollBehavior() {
  return window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches
    ? "auto"
    : "smooth";
}

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
        statusStyles[status] || "bg-slate-100 text-slate-700"
      }`}
    >
      {statusLabels[status] || status}
    </span>
  );
}

function EmptyWorkspace({ onImport, title, description }) {
  return (
    <div className="ml-panel flex min-h-72 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
      <div className="ml-empty-icon mb-5 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl">
        ↑
      </div>

      <h2 className="text-xl font-bold">{title}</h2>

      <p className="mt-3 max-w-md text-sm leading-6 text-slate-500">
        {description}
      </p>

      <button
        type="button"
        onClick={onImport}
        className="ml-primary-button mt-6 rounded-xl px-5 py-3 text-sm font-semibold"
      >
        Start New Import
      </button>
    </div>
  );
}

export default function App({ email, onLogout }) {
  const [page, setPage] = useState("imports");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    readPreference("matchledger-sidebar-collapsed", "no", ["yes", "no"]) === "yes"
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [selectedResult, setSelectedResult] = useState(null);

  const [theme, setTheme] = useState(initialTheme);
  const [accent, setAccent] = useState(initialAccent);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [scopeFilter, setScopeFilter] = useState("ALL");

  const reviewRef = useRef(null);
  const searchRef = useRef(null);
  const mainRef = useRef(null);

  const allResults = result?.results ?? [];

  const matchedCount = allResults.filter(
    (item) => item.status === "MATCHED"
  ).length;

  const exceptionCount = allResults.length - matchedCount;

  const matchRate = allResults.length
    ? Math.round((matchedCount / allResults.length) * 100)
    : 0;

  const filteredResults = useMemo(() => {
    const query = search.trim().toLowerCase();

    return allResults.filter((item) => {
      const searchableText = [
        item.registrationId,
        item.reason,
        item.transactionId,
        ...(item.transactionIds || []),
        ...(item.evidence?.payments || []).map(
          (payment) => payment.transactionId
        ),
        statusLabels[item.status] || item.status
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !query || searchableText.includes(query);

      const matchesStatus =
        statusFilter === "ALL" ||
        item.status === statusFilter;

      const matchesScope =
        scopeFilter === "ALL" ||
        (scopeFilter === "MATCHED" &&
          item.status === "MATCHED") ||
        (scopeFilter === "EXCEPTIONS" &&
          item.status !== "MATCHED");

      const matchesPage =
        page !== "exceptions" ||
        item.status !== "MATCHED";

      return (
        matchesSearch &&
        matchesStatus &&
        matchesScope &&
        matchesPage
      );
    });
  }, [
    allResults,
    search,
    statusFilter,
    scopeFilter,
    page
  ]);

  const [resultPage, setResultPage] = useState(0);
  const pageSize = 100;
  const lastPage = Math.max(0, Math.ceil(filteredResults.length / pageSize) - 1);
  const currentPage = Math.min(resultPage, lastPage);
  const offset = currentPage * pageSize;
  useEffect(() => setResultPage(0), [page, search, statusFilter, scopeFilter, result?.runId]);

  const availableStatuses = useMemo(
    () => [...new Set(allResults.map((item) => item.status))],
    [allResults]
  );

  const hasActiveFilters =
    search.trim() !== "" ||
    statusFilter !== "ALL" ||
    (page === "results" && scopeFilter !== "ALL");

  useEffect(() => {
    try {
      localStorage.setItem("matchledger-sidebar-collapsed", sidebarCollapsed ? "yes" : "no");
    } catch {
      // Sidebar still works without persistent preferences.
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem("matchledger-theme", theme);
    } catch {
      // Continue without persistence.
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;

    try {
      localStorage.setItem("matchledger-accent", accent);
    } catch {
      // Continue without persistence.
    }
  }, [accent]);
  
  useEffect(() => {
    if (!selectedResult) return;

    if (page !== "results" && page !== "exceptions") return;

    const frame = requestAnimationFrame(() => {
      reviewRef.current?.scrollIntoView({
        behavior: scrollBehavior(),
        block: "start"
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [selectedResult, page]);

  function navigate(nextPage) {
    setPage(nextPage);
    setSelectedResult(null);
    setSearch("");
    setStatusFilter("ALL");
    setScopeFilter(
      nextPage === "exceptions" ? "EXCEPTIONS" : "ALL"
    );

    window.scrollTo({
      top: 0,
      behavior: scrollBehavior()
    });
  }

  function handleImportComplete(data) {
    if (!data || !Array.isArray(data.results) ||
        !Number.isInteger(data.registrationCount) ||
        !Number.isInteger(data.paymentCount)) {
      console.warn("Ignoring incomplete reconciliation response", data);
      return;
    }
    setResult(data);
    setSelectedResult(null);
    setSearch("");
    setStatusFilter("ALL");
    setScopeFilter("ALL");
    navigate("overview");
  }

  function handleSelectResult(item) {
    if (selectedResult === item && reviewRef.current) {
      reviewRef.current.scrollIntoView({
        behavior: scrollBehavior(),
        block: "start"
      });
      return;
    }

    setSelectedResult(item);
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("ALL");
    setScopeFilter(
      page === "exceptions" ? "EXCEPTIONS" : "ALL"
    );
  }

  const summaryCards = [
    {
      title: "Registrations",
      value: result?.registrationCount ?? 0,
      description: "Uploaded records",
      tone: "normal"
    },
    {
      title: "Payments",
      value: result?.paymentCount ?? 0,
      description: "Payment rows",
      tone: "normal"
    },
{
      title: "Matched",
      value: matchedCount,
      description: "Matched classifications",
      tone: "success"
    },
    {
      title: "Exceptions",
      value: exceptionCount,
      description: "Require attention",
      tone: "warning"
    }
  ];

  function renderResults() {
    if (!result) {
      return (
        <EmptyWorkspace
          title="No reconciliation results yet"
          description="Upload your registration and payment CSV files to generate your first reconciliation."
          onImport={() => navigate("imports")}
        />
      );
    }

    return (
      <div className="space-y-6">
        <div className="ml-panel overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Search and filters */}
          <div className="border-b border-slate-200 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">
                  {page === "exceptions"
                    ? "Exception Queue"
                    : "Reconciliation Results"}
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  Search records and inspect the supporting evidence.
                </p>
              </div>

              <span className="ml-count-badge rounded-full px-3 py-2 text-xs font-semibold">
                {filteredResults.length} results
              </span>
            </div>

            <div className="relative mt-6">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>

              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Search registration or transaction..."
                aria-label="Search results"
                className="ml-search-field w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-12 pr-4 text-sm outline-none"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              {page === "results" ? (
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "ALL", label: "All Results" },
                    { id: "EXCEPTIONS", label: "Exceptions" },
                    { id: "MATCHED", label: "Matched" }
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={scopeFilter === option.id}
                      onClick={() =>
                        setScopeFilter(option.id)
                      }
                      className={`ml-filter-tab rounded-lg px-4 py-2 text-sm font-semibold ${
                        scopeFilter === option.id
                          ? "ml-filter-active"
                          : ""
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-sm text-slate-500">
                  Showing records requiring investigation
                </span>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={statusFilter}
                  onChange={(event) =>
                    setStatusFilter(event.target.value)
                  }
                  aria-label="Filter by status"
                  className="ml-filter-select rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none"
                >
                  <option value="ALL">All statuses</option>

                  {availableStatuses
                    .filter(
                      (status) =>
                        page !== "exceptions" ||
                        status !== "MATCHED"
                    )
                    .map((status) => (
                      <option key={status} value={status}>
                        {statusLabels[status] || status}
                      </option>
                    ))}
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ml-clear-button rounded-lg px-3 py-2 text-sm font-semibold"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <p
              aria-live="polite"
              className="mt-4 text-xs text-slate-500"
            >
              Showing {filteredResults.length ? offset + 1 : 0}?{Math.min(offset + pageSize, filteredResults.length)} of{" "}
              {page === "exceptions"
                ? exceptionCount
                : allResults.length}{" "}
              records
            </p>
          </div>

          {lastPage > 0 && (
            <nav aria-label="Results pages" className="flex items-center justify-end gap-4 px-4 py-3 text-sm">
              <button disabled={!currentPage} className="disabled:opacity-40" onClick={() => setResultPage(currentPage - 1)}>Previous</button>
              <span>Page {currentPage + 1} of {lastPage + 1}</span>
              <button disabled={currentPage === lastPage} className="disabled:opacity-40" onClick={() => setResultPage(currentPage + 1)}>Next</button>
            </nav>
          )}
          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-semibold">
                    Registration
                  </th>
                  <th className="px-6 py-4 font-semibold">
                    Outcome
                  </th>
                  <th className="px-6 py-4 font-semibold">
                    Explanation
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredResults.slice(offset, offset + pageSize).map((item, index) => (
                  <tr
                    key={item.id || `${item.registrationId}-${index}`}
                    className={`ml-result-row border-t border-slate-100 ${
                      selectedResult === item
                        ? "ml-row-selected"
                        : ""
                    }`}
                  >
                    <td className="px-6 py-4">
                      <button
                        type="button"
                        onClick={() => handleSelectResult(item)}
                        aria-expanded={selectedResult === item}
                        aria-controls={
                          selectedResult === item
                            ? "record-investigation"
                            : undefined
                        }
                        className="ml-accent-text rounded font-semibold hover:underline"
                      >
                        {item.registrationId}
                      </button>
                    </td>

                    <td className="px-6 py-4">
                      <StatusBadge status={item.status} />
                    </td>

                    <td className="px-6 py-4 text-slate-500">
                      {item.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredResults.length === 0 && (
              <div className="px-6 py-14 text-center">
                <p className="font-bold">
                  No matching records
                </p>

                <p className="mt-2 text-sm text-slate-500">
                  Try another search term or filter.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    clearFilters();
                    searchRef.current?.focus();
                  }}
                  className="ml-clear-button mt-4 rounded-lg px-4 py-2 text-sm font-semibold"
                >
                  Reset filters
                </button>
              </div>
            )}
          </div>
        </div>

        {selectedResult && (
          <div
            ref={reviewRef}
            id="record-investigation"
            className="ml-view-enter ml-scroll-target"
          >
            <ExceptionReview
              result={selectedResult}
              onClose={() => setSelectedResult(null)}
            />
          </div>
        )}

        <p className="text-xs leading-6 text-slate-500">
          MatchLedger classifies uploaded records. It does not
          independently confirm bank settlements or payment-provider
          transactions.
        </p>
      </div>
    );
  }

  return (
    <div className="ml-shell min-h-screen">
      {/* Top header */}
      <header className="ml-header sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <button
            type="button"
            onClick={() => navigate("overview")}
            className="flex items-center gap-3 text-left"
            aria-label="MatchLedger overview"
          >
            <div className="ml-brand-icon flex h-10 w-10 items-center justify-center rounded-xl text-xl font-bold text-white">
              ≋
            </div>

            <div>
              <p className="text-lg font-extrabold tracking-tight">
                Match
                <span className="ml-accent-text">Ledger</span>
              </p>
              <p className="text-[11px] text-slate-500">
                Reconciliation Workspace
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="ml-theme-control rounded-xl border border-slate-200 bg-white p-2.5 lg:hidden"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              <NavIcon name="menu" />
            </button>
            <span className="max-w-44 truncate text-sm">{email}</span>
            <button type="button" onClick={onLogout} className="ml-accent-text text-sm font-semibold hover:underline">
              Log out
            </button>
            <div
              role="group"
              aria-label="Accent colour"
              className="ml-theme-control flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              {accents.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-label={`${option.label} accent`}
                  title={`${option.label} accent`}
                  aria-pressed={accent === option.id}
                  onClick={() => setAccent(option.id)}
                  className="ml-accent-dot h-6 w-6 rounded-full border-2 border-transparent"
                  style={{
                    backgroundColor: option.color
                  }}
                />
              ))}
            </div>

            <button
              type="button"
              className="ml-theme-control rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold shadow-sm"
              onClick={() =>
                setTheme((current) =>
                  current === "dark" ? "light" : "dark"
                )
              }
            >
              {theme === "dark"
                ? "☀ Light mode"
                : "☾ Dark mode"}
            </button>
          </div>
        </div>
      </header>

      {/* Sidebar + content */}
      <div className="mx-auto flex max-w-[1600px]">
        <Sidebar
          page={page}
          onNavigate={navigate}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          exceptionCount={exceptionCount}
        />

        <main
          ref={mainRef}
          className="min-w-0 flex-1 px-5 py-8 lg:px-10 lg:py-10"
        >
          {/* Changing the key replays the page transition */}
          <div key={page} className="ml-view-enter">
            {/* Page heading */}
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="ml-accent-text mb-2 text-xs font-bold uppercase tracking-[0.18em]">
                  MatchLedger / {page}
                </p>

                <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                  {page === "overview" && "Workspace Overview"}
                  {page === "imports" && "New Reconciliation"}
                  {page === "history" && "Reconciliation History"}
                  {page === "results" && "Reconciliation Results"}
                  {page === "exceptions" && "Exception Investigation"}
                  {page === "reports" && "Reports & Exports"}
                </h1>

                <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">
                  {page === "overview" &&
                    "A clear snapshot of your latest reconciliation."}
                  {page === "imports" &&
                    "Upload, map, validate and reconcile your records."}
                  {page === "history" &&
                    "Revisit your saved reconciliation runs and investigate previous findings."}
                  {page === "results" &&
                    "Search classifications and inspect supporting evidence."}
                  {page === "exceptions" &&
                    "Focus on records that need human attention."}
                  {page === "reports" &&
                    "Download reconciliation results and exception reports as CSV files."}
                </p>
              </div>

              {page !== "imports" && (
                <button
                  type="button"
                  onClick={() => navigate("imports")}
                  className="ml-primary-button rounded-xl px-5 py-3 text-sm font-semibold"
                >
                  + New Import
                </button>
              )}
            </div>

            {/* Overview */}
            {page === "overview" && (
              <>
                {!result ? (
                  <EmptyWorkspace
                    title="Your workspace is ready"
                    description="Run a reconciliation to populate the dashboard with real data from your uploaded files."
                    onImport={() => navigate("imports")}
                  />
                ) : (
                  <div className="space-y-7">
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {summaryCards.map((card) => (
                        <div
                          key={card.title}
                          className="ml-lift-card rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                        >
                          <p className="text-sm font-medium text-slate-500">
                            {card.title}
                          </p>

                          <p
                            className={`mt-3 text-4xl font-extrabold ${
                              card.tone === "success"
                                ? "text-emerald-600"
                                : card.tone === "warning"
                                  ? "text-amber-600"
                                  : "text-slate-900"
                            }`}
                          >
                            {card.value}
                          </p>

                          <p className="mt-2 text-xs text-slate-500">
                            {card.description}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-6 xl:grid-cols-5">
                      <div className="ml-panel rounded-2xl border border-slate-200 bg-white p-6 xl:col-span-3">
                        <h2 className="text-lg font-bold">
                          Reconciliation Summary
                        </h2>

                        <p className="mt-2 text-sm text-slate-500">
                          Share of outcomes classified as matched.
                        </p>

                        <div className="mt-8 flex items-end gap-3">
                          <span className="text-5xl font-extrabold">
                            {matchRate}%
                          </span>

                          <span className="pb-1 text-sm text-slate-500">
                            matched results
                          </span>
                        </div>

                        <div
                          className="ml-progress-track mt-5 h-3 overflow-hidden rounded-full"
                          role="progressbar"
                          aria-label="Match rate"
                          aria-valuenow={matchRate}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className="ml-progress-fill h-full rounded-full"
                            style={{ width: `${matchRate}%` }}
                          />
                        </div>

                        <p className="mt-4 text-xs leading-5 text-slate-500">
                          Calculated from reconciliation outcomes,
                          including unlinked payment results. This
                          is not a confirmed settlement percentage.
                        </p>
                      </div>
                      <div className="ml-panel rounded-2xl border border-slate-200 bg-white p-6 xl:col-span-2">
                        <h2 className="text-lg font-bold">
                          Status Breakdown
                        </h2>

                        <div className="mt-5 space-y-3">
                          {Object.entries(result.summary ?? {}).map(
                            ([status, count]) => (
                              <div
                                key={status}
                                className="flex items-center justify-between gap-3"
                              >
                                <StatusBadge status={status} />
                                <span className="font-bold">
                                  {count}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => navigate("results")}
                        className="ml-action-card rounded-2xl border border-slate-200 bg-white p-6 text-left"
                      >
                        <span className="ml-accent-text text-2xl">
                          ≡
                        </span>

                        <h3 className="mt-4 text-lg font-bold">
                          Explore Results
                        </h3>

                        <p className="mt-2 text-sm text-slate-500">
                          Search and filter all classified records.
                        </p>

                        <span className="ml-accent-text mt-5 inline-block text-sm font-bold">
                          View results →
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate("exceptions")}
                        className="ml-action-card rounded-2xl border border-slate-200 bg-white p-6 text-left"
                      >
                        <span className="ml-accent-text text-2xl">
                          ◇
                        </span>

                        <h3 className="mt-4 text-lg font-bold">
                          Investigate Exceptions
                        </h3>

                        <p className="mt-2 text-sm text-slate-500">
                          Review the {exceptionCount} result(s)
                          requiring attention.
                        </p>

                        <span className="ml-accent-text mt-5 inline-block text-sm font-bold">
                          Open exceptions →
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Import workflow */}
            {page === "imports" && (
              <ImportWizard onComplete={handleImportComplete} />
            )}

            {page === "history" && <SavedHistory />}

            {/* Results and exceptions share the same table */}
            {(page === "results" || page === "exceptions") &&
              renderResults()}

            {/* Reports downloads */}
            {page === "reports" && (
              <ReportsPanel result={result} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

