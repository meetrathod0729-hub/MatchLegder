
const money = (paise) => {
  if (!Number.isSafeInteger(paise)) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(paise / 100);
};

export default function ExceptionReview({ result, onClose }) {
  if (!result) return null;

  const registrations = result.evidence?.registrations || [];
  const payments = result.evidence?.payments || [];

  const amountDue = registrations[0]?.amountDuePaise;

  const successfulPayments = payments.filter(
    (payment) => payment.status === "SUCCESS"
  );

  const totalRecorded = successfulPayments.reduce(
    (sum, payment) => sum + payment.amountPaise,
    0
  );

  const isMismatch = result.status === "AMOUNT_MISMATCH";

  const difference = result.differencePaise;

  const hasDifference =
    isMismatch && Number.isSafeInteger(difference);

  const differenceLabel = hasDifference
    ? difference > 0
      ? "Short payment"
      : difference < 0
        ? "Overpayment recorded"
        : "No difference"
    : null;

  return (
    <section
      id="exception-review"
      aria-labelledby="review-heading"
      className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
            Record Investigation
          </p>

          <h2
            id="review-heading"
            className="mt-2 text-2xl font-bold"
          >
            {result.registrationId}
          </h2>

          <p className="mt-2 text-sm text-slate-500">
            {result.status.replaceAll("_", " ")}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium transition hover:bg-slate-50"
        >
          Close Review
        </button>
      </div>

      <div className="space-y-7 p-6">
        {/* Explanation */}
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold text-amber-900">
            Reconciliation Explanation
          </p>

          <p className="mt-1 text-sm text-amber-800">
            {result.reason}
          </p>
        </div>

        {/* Amount summary */}
        <div
          className={`grid gap-4 ${
            hasDifference
              ? "sm:grid-cols-3"
              : "sm:grid-cols-2"
          }`}
        >
          <div className="rounded-xl bg-slate-50 p-5">
            <p className="text-sm text-slate-500">
              Expected Amount
            </p>

            <p className="mt-2 text-2xl font-bold">
              {money(amountDue)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 p-5">
            <p className="text-sm text-slate-500">
              Successful Payment Records
            </p>

            <p className="mt-2 text-2xl font-bold">
              {money(totalRecorded)}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              {successfulPayments.length} successful record(s)
            </p>
          </div>

          {/* Difference card — only for amount mismatches */}
          {hasDifference && (
            <div
              className={`rounded-xl border p-5 ${
                difference > 0
                  ? "border-red-200 bg-red-50"
                  : "border-orange-200 bg-orange-50"
              }`}
            >
              <p className="text-sm font-medium text-slate-600">
                Amount Difference
              </p>

              <p
                className={`mt-2 text-2xl font-bold ${
                  difference > 0
                    ? "text-red-700"
                    : "text-orange-700"
                }`}
              >
                {money(Math.abs(difference))}
              </p>

              <p className="mt-1 text-sm font-semibold text-slate-700">
                {differenceLabel}
              </p>
            </div>
          )}
        </div>

        {/* Evidence records */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Registrations */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="border-b border-slate-200 p-4">
              <h3 className="font-bold">
                Registration Records
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                {registrations.length} linked record(s)
              </p>
            </div>

            <div className="space-y-3 p-4">
              {registrations.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No matching registration found.
                </p>
              ) : (
                registrations.map((registration, index) => (
                  <div
                    key={index}
                    className="rounded-lg bg-slate-50 p-4 text-sm"
                  >
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500">
                        Registration ID
                      </span>

                      <span className="font-semibold">
                        {registration.registrationId}
                      </span>
                    </div>

                    <div className="mt-3 flex justify-between gap-3">
                      <span className="text-slate-500">
                        Amount Due
                      </span>

                      <span className="font-semibold">
                        {money(registration.amountDuePaise)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Payments */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="border-b border-slate-200 p-4">
              <h3 className="font-bold">
                Payment Records
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                {payments.length} linked record(s)
              </p>
            </div>

            <div className="space-y-3 p-4">
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No linked payment records found.
                </p>
              ) : (
                payments.map((payment, index) => (
                  <div
                    key={index}
                    className="rounded-lg bg-slate-50 p-4 text-sm"
                  >
                    <div className="flex flex-wrap justify-between gap-3">
                      <span className="text-slate-500">
                        Transaction ID
                      </span>

                      <span className="font-semibold">
                        {payment.transactionId}
                      </span>
                    </div>

                    <div className="mt-3 flex justify-between gap-3">
                      <span className="text-slate-500">
                        Recorded Amount
                      </span>

                      <span className="font-semibold">
                        {money(payment.amountPaise)}
                      </span>
                    </div>

                    <div className="mt-3 flex justify-between gap-3">
                      <span className="text-slate-500">
                        Payment Status
                      </span>

                      <span
                        className={`font-semibold ${
                          payment.status === "SUCCESS"
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }`}
                      >
                        {payment.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {result.evidence?.related?.length > 0 && (
          <details className="rounded-xl border border-slate-200 p-4">
            <summary className="cursor-pointer font-semibold">Linked records ({result.evidence.related.length})</summary>
            {result.evidence.related.map(({ role, ...values }, index) => (
              <div key={index} className="mt-3 break-words border-t border-slate-200 pt-3 text-sm">
                <strong>{role}</strong>
                {Object.entries(values).map(([field, value]) => <p key={field}>{field} · {value}</p>)}
              </div>
            ))}
          </details>
        )}

        {/* Disclaimer */}
        {result.status !== "MATCHED" && (
          <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
            <p className="text-sm leading-6 text-blue-900">
              This discrepancy requires human investigation.
              MatchLedger compares uploaded records and does
              not independently confirm bank transactions.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
