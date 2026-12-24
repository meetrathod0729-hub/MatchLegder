import { useEffect, useState } from "react";
import {
  fetchRuns,
  fetchRunResults
} from "../../api/runs.js";
import ExceptionReview from "../exceptions/ExceptionReview.jsx";
const PAGE_SIZE = 100;

function displayDate(value) {
  return new Date(value).toLocaleString("en-IN");
}

export default function SavedHistory() {
  const [runs, setRuns] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadRuns() {
      try {
        const data = await fetchRuns();
        if (!cancelled) setRuns(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoadingRuns(false);
      }
    }

    loadRuns();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeRun) return;

    let cancelled = false;

    async function loadPage() {
      setLoading(true);
      setError("");
      setSelected(null);

      try {
        const data = await fetchRunResults(
          activeRun.id,
          page
        );

        if (!cancelled) {
          setRecords(
            data.results.map(item => ({
              ...item,
              status: item.classification
            }))
          );

          setTotal(data.total);
        }
      } catch (err) {
        if (!cancelled) {
          setRecords([]);
          setTotal(0);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPage();

    return () => {
      cancelled = true;
    };
  }, [activeRun?.id, page]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  function openRun(run) {
    setActiveRun(run);
    setRecords([]);
    setSelected(null);
    setPage(1);
  }

  if (loadingRuns) {
    return <p className="text-slate-500">
      Loading saved runs...
    </p>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          {error}
        </p>
      )}

      {!activeRun ? (
        <div className="space-y-4">
          <h2 className="text-xl font-bold">
            Previous Reconciliations
          </h2>

          {runs.length === 0 && !error && (
            <div className="ml-panel rounded-2xl p-6">
              No saved runs found yet.
            </div>
          )}

          {runs.map(run => {
            const matched = run.summary?.MATCHED || 0;
            const findings = run._count?.results || 0;

            return (
              <article
                key={run.id}
                className="ml-panel rounded-2xl border border-slate-200 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm text-slate-500">
                      {displayDate(run.createdAt)}
                    </p>

                    <h3 className="mt-2 text-lg font-bold">
                      {run.registrationCount.toLocaleString()} registrations
                    </h3>

                    <p className="mt-2 text-sm text-slate-500">
                      {run.paymentCount.toLocaleString()} payments
                      {" · "}
                      {matched.toLocaleString()} matched
                      {" · "}
                      {findings.toLocaleString()} findings
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openRun(run)}
                    className="ml-primary-button rounded-xl px-5 py-3 text-sm font-semibold"
                  >
                    View Results
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setActiveRun(null);
              setSelected(null);
            }}
            className="ml-theme-control rounded-xl px-4 py-2 font-semibold"
          >
            ← Back to History
          </button>

          <div className="ml-panel rounded-2xl border border-slate-200 p-5">
            <h2 className="text-xl font-bold">
              Saved Reconciliation
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              {displayDate(activeRun.createdAt)}
              {" · "}
              {activeRun.registrationCount.toLocaleString()} registrations
            </p>

            <p className="mt-2 text-sm text-slate-500">
              {total.toLocaleString()} saved findings
            </p>
          </div>

          <div className="ml-panel overflow-hidden rounded-2xl border border-slate-200">
            {loading ? (
              <p className="p-6 text-slate-500">
                Loading results...
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="p-4">Registration</th>
                      <th className="p-4">Classification</th>
                      <th className="p-4">Explanation</th>
                    </tr>
                  </thead>

                  <tbody>
                    {records.map(record => (
                      <tr
                        key={record.id}
                        className="border-b border-slate-200"
                      >
                        <td className="p-4">
                          <button
                            type="button"
                            onClick={() => setSelected(record)}
                            className="ml-accent-text font-semibold hover:underline"
                          >
                            {record.registrationId}
                          </button>
                        </td>

                        <td className="p-4">
                          {record.classification.replaceAll("_", " ")}
                        </td>

                        <td className="p-4 text-slate-500">
                          {record.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-4 p-4">
                <button
                  disabled={page === 1 || loading}
                  onClick={() => setPage(value => value - 1)}
                  className="disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="text-sm">
                  Page {page} of {totalPages}
                </span>

                <button
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage(value => value + 1)}
                  className="disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {selected && (
            <ExceptionReview
              result={selected}
              onClose={() => setSelected(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}
