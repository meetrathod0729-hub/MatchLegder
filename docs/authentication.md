# Supabase email authentication

1. In Authentication, enable new user signups and Email. Enable Confirm email and set the password minimum to 8 or higher. Configure custom SMTP for delivery to users outside the Supabase project team.
2. In Authentication → URL Configuration set Site URL to http://localhost:5173 for local development. Allow the frontend origin as a redirect URL. Use the HTTPS frontend URL in production.
3. Copy the project URL and publishable key from Connect or Project Settings → API Keys. Fill in frontend/.env and backend/.env using their .env.example files. Preserve the existing DATABASE_URL. Use the same project for Auth and Prisma. Keep database credentials and any secret or service role keys out of Vite.
4. From backend run `npx prisma migrate status`. Check the target and pending migrations. On an existing installation the init migration should already be recorded. If tables exist without migration history, baseline the matching initial schema first. Run `npx prisma migrate deploy` using a migration-capable direct or session pooler connection.
5. Run `npm run dev` from the project root. Register, confirm email, upload the fixture CSVs and verify the run owner in Table Editor. Log out and try a second account. GET /api/runs with its bearer token should exclude the first account's runs.

The migration enables RLS on all three app tables. Keep them private without browser access policies. Prisma needs a trusted database role with table owner access or BYPASSRLS. Express checks tokens with Supabase and filters queries by user UUID. Supabase stores credentials. Existing runs keep a null owner and are hidden. To assign a verified historical run, use the SQL editor with actual UUIDs.

```sql
UPDATE public."ReconciliationRun"
SET "ownerId" = 'SUPABASE_USER_UUID'
WHERE id = 'RUN_UUID' AND "ownerId" IS NULL;
```

Account deletion does not automatically delete run history.
