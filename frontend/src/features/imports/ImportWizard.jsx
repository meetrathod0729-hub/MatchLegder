import { useEffect, useState } from "react";
import { getUploadLimits, requestDatasets } from "../../api/reconcile.js";
import { fields, required, roles, suggest, validatePlan } from "../../../../packages/reconciliation-engine/src/datasets.js";

const steps = ["Files & roles", "Map columns", "Join datasets", "Review"];
const primary = "ml-primary-button rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-50";
const secondary = "ml-theme-control rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold";

function assign(role, headers) {
  return { role, mapping: role ? suggest(role, headers) : {}, join: null };
}

function detect(headers) {
  const candidates = ["payments", "registrations", "tickets", "attendees", "reference"];
  return candidates.find(role => {
    const mapping = suggest(role, headers);
    return fields[role].every(field => !required(role, field) || mapping[field]);
  }) || "";
}

function Select({ label, value, options, onChange, placeholder = "Choose column" }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      {label}
      <select className="ml-filter-select mt-2 block w-full rounded-xl border border-slate-200 bg-white p-3"
        value={value || ""} onChange={event => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        {options.map(key => <option key={key} value={key}>{key}</option>)}
      </select>
    </label>
  );
}

function Sample({ data }) {
  return (
    <details className="rounded-xl border border-slate-200">
      <summary className="cursor-pointer break-words bg-slate-50 p-3 text-sm">
        <span className="ml-accent-text font-semibold">Preview {data.sampleRows.length} rows</span>
        <span className="ml-2 text-slate-500">{data.headers.join(" · ")}</span>
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{data.headers.map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
          <tbody>{data.sampleRows.map((row, i) => (
            <tr key={i} className="border-t border-slate-100">
              {data.headers.map(h => <td key={h} className="max-w-xs break-words p-3">{row[h]}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
  );
}

function Join({ files, data, update }) {
  const { parent, source, target } = data.join;
  const destination = files.find(f => f.role === parent);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Select label="Source column" options={data.headers} value={source}
        onChange={source => update({ ...data.join, source })} />
      <label className="min-w-0 text-sm font-medium">Destination dataset
        <select value={parent} className="ml-filter-select mt-2 w-full rounded-xl border border-slate-200 bg-white p-3"
          onChange={event => update({ source, parent: event.target.value, target: "" })}>
          {files.filter(f => f !== data).map(f => (
            <option key={f.role} value={f.role}>{roles[f.role]} · {f.file.name}</option>
          ))}
        </select>
      </label>
      <Select label="Destination column" options={destination?.headers || []} value={target}
        onChange={target => update({ ...data.join, target })} />
    </div>
  );
}

export default function ImportWizard({ onComplete }) {
  const [files, setFiles] = useState([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState({});

  const [limits, setLimits] = useState(null);
  useEffect(() => {
    getUploadLimits().then(setLimits).catch(() => setLimits(null));
  }, []);

  function change(next) {
    setError("");
    setFiles(next);
  }

  function update(data, patch, reset = false) {
    change(files.map(item => ({
      ...item,
      ...(item === data ? patch : {}),
      ...(reset ? { join: null } : {})
    })));
  }

  async function add(event) {
    const batch = Array.from(event.target.files);
    event.target.value = "";
    if (!batch.length) return;
    if (files.length + batch.length > 5) return setError("Choose up to five files in total.");
    if (batch.some(f => !/\.csv$/i.test(f.name))) {
      return setError("Choose CSV files only.");
    }
    if (limits && batch.some(file => file.size > limits.fileBytes)) {
      return setError("Maximum " + limits.fileBytes / 1048576 + " MiB per CSV.");
    }
    const combined = [...files.map(f => f.file), ...batch];
    if (limits && combined.reduce((sum, file) => sum + file.size, 0) > limits.maxBytes) {
      return setError("Maximum " + limits.maxBytes / 1048576 + " MiB across all CSV files.");
    }
    const fingerprints = combined.map(f => JSON.stringify([f.name, f.size, f.lastModified]));
    if (new Set(fingerprints).size !== fingerprints.length) return setError("This file was already added.");
    setBusy(true);
    setError("");
    try {
      const previews = await requestDatasets(batch.map(file => ({ file })), "/preview");
      change([...files, ...previews.map((p, i) => ({
        ...p, file: batch[i], ...assign(detect(p.headers), p.headers)
      }))]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function go(next) {
    setError("");
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  async function advance() {
    setBusy(true);
    setError("");
    try {
      if (step === 0) {
        const assigned = new Set(files.map(f => f.role));
        if (assigned.has("")) throw Error("Choose a role for every file.");
        if (assigned.size !== files.length) throw Error("Use each role only once.");
        if (!assigned.has("registrations") || !assigned.has("payments")) throw Error("Include Registrations and Payments.");
      } else if (step === 1) {
        validatePlan(files, false);
        const root = files.find(f => f.role === "registrations");
        change(files.map(f => f === root || f.join ? f : {
          ...f, join: { parent: root.role, source: f.mapping.registration_id, target: root.mapping.registration_id }
        }));
      } else if (step === 2) {
        validatePlan(files);
        setCounts(await requestDatasets(files, "/review"));
      } else {
        onComplete(await requestDatasets(files));
        return;
      }
      go(step + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ml-panel rounded-2xl border border-slate-200 bg-white shadow-sm">
      <ol className="flex flex-wrap gap-2 border-b border-slate-200 p-5">
        {steps.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined}
            className={"rounded-full px-4 py-2 text-sm font-semibold " + (step === i ? "ml-count-badge" : "text-slate-500")}>
            {i + 1}. {name}
          </li>
        ))}
      </ol>
      <fieldset disabled={busy} key={step} className="ml-view-enter min-w-0 space-y-5 p-5 sm:p-7">
        <div>
          <h2 className="text-xl font-bold">{steps[step]}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">{[
            "Add Registrations and Payments, plus up to three supporting files. Use each role once.",
            "Choose a different CSV column for each field. Required fields have an asterisk. You can join on any column in the next step.",
            "Link each file to Registrations directly or through another file. Keys can have different names. Values must match exactly after trimming spaces.",
            "Check the mappings and linked row counts. Only successful unlinked payments appear as exceptions. Unlinked supporting rows are omitted."
          ][step]}</p>
        </div>
        {step === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-5">
            <div>
              <p className="font-semibold">{files.length} of 5 files added</p>
              <p className="mt-1 text-sm text-slate-500">2–5 CSV files · {limits ? <>{limits.fileBytes / 1048576} MiB and {limits.maxRows.toLocaleString()} rows per file ? {limits.maxBytes / 1048576} MiB and {limits.maxCells.toLocaleString()} cells total</> : "Server checks upload limits"}</p>
            </div>
            {files.length < 5 && <label className={primary + " cursor-pointer focus-within:ring-2"}>
              + Add CSV files
              <input className="sr-only" type="file" multiple accept=".csv,text/csv" onChange={add} />
            </label>}
          </div>
        )}
        {files.map(data => {
          const { file, role, mapping, join, headers, totalRows } = data;
          return (
            <article key={JSON.stringify([file.name, file.size, file.lastModified])}
              className="min-w-0 space-y-4 rounded-2xl border border-slate-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  {step > 0 && <p className="ml-accent-text text-xs font-bold uppercase tracking-wider">{roles[role]}</p>}
                  <h3 className="break-all font-bold">{file.name}</h3>
                  <p className="text-sm text-slate-500">{totalRows.toLocaleString()} records · {headers.length} columns</p>
                </div>
                {step === 0 && <>
                  <label className="text-sm font-semibold">Role
                    <select className="ml-filter-select ml-2 rounded-lg border border-slate-200 bg-white p-2"
                      value={role} onChange={event => update(data, assign(event.target.value, headers), true)}>
                      <option value="">Select role</option>
                      {Object.entries(roles).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                  </label>
                  <button className={secondary} aria-label={"Remove " + file.name}
                    onClick={() => change(files.filter(f => f !== data).map(f => ({ ...f, join: null })))}>
                    Remove
                  </button>
                </>}
              </div>
              {step === 1 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {fields[role].map(field => (
                    <Select key={field} label={field + (required(role, field) ? " *" : "")}
                      options={headers} value={mapping[field]} placeholder={required(role, field) ? "Choose column" : "Skip field"}
                      onChange={value => update(data, { mapping: { ...mapping, [field]: value } }, true)} />
                  ))}
                </div>
              )}
              {step === 2 && join && <Join files={files} data={data} update={join => update(data, { join })} />}
              {step >= 2 && !join && <p className="ml-accent-text text-sm font-semibold">Primary dataset · {mapping.registration_id}</p>}
              {step === 3 && <>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(mapping).filter(([, value]) => value).map(([field, value]) => (
                    <span key={field} className="break-all rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      {value} → <strong>{field}</strong>
                    </span>
                  ))}
                </div>
                {join && <div className="break-words text-sm">
                  <strong>{join.source} → {roles[join.parent]} / {join.target}</strong>
                  <p className="mt-1">{counts[role]} linked · {totalRows - counts[role]} unlinked</p>
                </div>}
              </>}
              <Sample data={data} />
            </article>
          );
        })}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {step > 0 && <button className={secondary} onClick={() => go(step - 1)}>Back</button>}
          <button className={primary + " ml-auto"} onClick={advance} disabled={busy || files.length < 2}>
            {busy ? "Processing…" : ["Map columns →", "Configure joins →", "Review import →", "Run reconciliation"][step]}
          </button>
        </div>
      </fieldset>
    </section>
  );
}

