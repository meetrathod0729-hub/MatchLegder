

## Large CSV imports

Set the CSV variables in backend/.env.example in the API environment and restart the API. Defaults allow 64 MiB and 300,000 data rows per file, 128 MiB and 4 million cells per request, and one active import per API process. A record is limited to 10,000 characters and 250 columns. The wizard reads the current limits from the authenticated API.

Preview streams the entire file and retains five samples. Review and reconciliation upload the files again and hold parsed rows and joins in memory. PostgreSQL expands parameterized JSON batches of up to 10,000 rows in one transaction. RECONCILIATION_TIMEOUT_MS defaults to 1800000 (30 minutes). Batch logs show progress before commit. Results are returned in one JSON response and paginated in the browser. A disconnected client may leave an in-progress transaction running. Check saved runs before retrying.

Before deployment, test representative files with a staging database, including concurrent clients. Size worker memory for the join and JSON response. Set proxy body limits above the combined file limit plus multipart overhead and allow sufficient upload, database and response time. Lower the API limits when the host cannot accommodate them. For larger workloads use resumable object storage uploads, queued workers with disk-backed joins and server-side result pagination.

To exercise the optional synthetic fixture from the repository root in PowerShell, set `$env:MATCHLEDGER_STRESS_DIR = 'tests/MatchLedger_250k_stress_test'` and run `node --test backend/tests/largeImport.test.js`. This test simulates authentication and database writes.
