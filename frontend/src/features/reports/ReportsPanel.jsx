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

// Convert a value into a safe CSV cell.
// Prefix dangerous spreadsheet formula characters
// so Excel doesn't interpret uploaded data as formulas.
function csvCell(value) {
  let text = String(value ?? "");

  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function toCsv(headers, rows) {
  return [
    headers.map(csvCell).join(","),
    ...rows.map((row) =>
      row.map(csvCell).join(",")
    )
  ].join("\r\n");
}

function downloadCsv(filename, content) {
  // UTF-8 BOM improves Excel compatibility.
  const blob = new Blob(["\uFEFF", content], {
    type: "text/csv;charset=utf-8"
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  // Release the temporary download URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function amountRupees(paise) {
  if (!Number.isSafeInteger(paise)) {
    return "";
  }

  return (paise / 100).toFixed(2);
}

function getPaymentIds(item) {
  const ids = [
    ...(item.transactionIds || []),
    ...(item.transactionId ? [item.transactionId] : [])
  ];

  return [...new Set(ids)].join("; ");
}

function buildRows(results) {
  return results.map((item) => [
    item.registrationId,
    statusLabels[item.status] || item.status,
    item.reason,
    amountRupees(item.amountDuePaise),
    amountRupees(item.differencePaise),
    getPaymentIds(item),
    item.successfulPaymentCount ?? "",
    item.reviewStatus || "Not reviewed"
  ]);
}

const HEADERS = [
  "Registration ID",
  "Classification",
  "Explanation",
  "Expected Amount INR",
  "Difference INR",
  "Transaction IDs",
  "Successful Payment Records",
  "Review Status"
];

export default function ReportsPanel({ result }) {
  const results = result?.results ?? [];

  const exceptions = results.filter(
    (item) => item.status !== "MATCHED"
  );

  const matched = results.length - exceptions.length;

  function exportResults() {
    downloadCsv(
      "matchledger-full-results.csv",
      toCsv(HEADERS, buildRows(results))
    );
  }

  function exportExceptions() {
    downloadCsv(
      "matchledger-exceptions.csv",
      toCsv(HEADERS, buildRows(exceptions))
    );
  }

  if (!result) {
    return (
      <section className="ml-panel rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <div className="ml-empty-icon mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl text-3xl">
          ↓
        </div>

        <h2 className="text-xl font-bold">
          No reports available yet
        </h2>

        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500">
          Complete a reconciliation first. You can then
          download its results and exceptions as CSV files.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-7">
      {/* Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            label: "Classified Results",
            value: results.length
          },
          {
            label: "Matched",
            value: matched
          },
          {
            label: "Exceptions",
            value: exceptions.length
          }
        ].map((card) => (
          <div
            key={card.label}
            className="ml-lift-card ml-panel rounded-2xl border border-slate-200 bg-white p-6"
          >
            <p className="text-sm text-slate-500">
              {card.label}
            </p>

            <p className="mt-3 text-3xl font-extrabold">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Export options */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="ml-lift-card ml-panel rounded-2xl border border-slate-200 bg-white p-7">
          <div className="ml-empty-icon flex h-12 w-12 items-center justify-center rounded-xl text-2xl">
            ↓
          </div>

          <h2 className="mt-5 text-xl font-bold">
            Full Reconciliation Report
          </h2>

          <p className="mt-3 min-h-16 text-sm leading-6 text-slate-500">
            Export all results, including matched records,
            discrepancies, transaction references and
            explanations.
          </p>

          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-5">
            <span className="text-sm text-slate-500">
              {results.length} records · CSV
            </span>

            <button
              type="button"
              onClick={exportResults}
              className="ml-primary-button rounded-xl px-5 py-3 text-sm font-semibold"
            >
              Download CSV ↓
            </button>
          </div>
        </section>

        <section className="ml-lift-card ml-panel rounded-2xl border border-slate-200 bg-white p-7">
          <div className="ml-empty-icon flex h-12 w-12 items-center justify-center rounded-xl text-2xl">
            !
          </div>

          <h2 className="mt-5 text-xl font-bold">
            Exception Report
          </h2>

          <p className="mt-3 min-h-16 text-sm leading-6 text-slate-500">
            Export only the records requiring investigation.
            Useful for reviewing discrepancies outside
            MatchLedger.
          </p>

          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-5">
            <span className="text-sm text-slate-500">
              {exceptions.length} records · CSV
            </span>

            <button
              type="button"
              onClick={exportExceptions}
              disabled={exceptions.length === 0}
              className="ml-primary-button rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-50"
            >
              Download CSV ↓
            </button>
          </div>
        </section>
      </div>

      {/* Transparency */}
      <div className="rounded-xl border border-blue-100 bg-blue-50 p-5">
        <p className="text-sm leading-6 text-blue-900">
          <strong>Report scope:</strong> These files are
          generated from the current reconciliation loaded
          in your browser. They do not confirm bank settlement.
          Downloads are not yet recorded in an audit log.
        </p>
      </div>
    </div>
  );
}
