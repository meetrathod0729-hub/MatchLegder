import { useEffect, useState } from "react";
import { supabase } from "../api/client.js";
import App from "./App.jsx";

export default function AuthGate() {
  const [session, setSession] = useState(undefined);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (next || event === "SIGNED_OUT") {
        setMessage("");
        setSignup(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const credentials = {
      email: form.elements.email.value.trim(),
      password: form.elements.password.value
    };
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = signup
        ? await supabase.auth.signUp({
            ...credentials,
            options: { emailRedirectTo: window.location.origin }
          })
        : await supabase.auth.signInWithPassword(credentials);
      if (error) setMessage(error.message);
      else if (!data.session) {
        form.elements.password.value = "";
        setSignup(false);
        setMessage("Check your inbox to confirm your email, then log in.");
      }
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) window.alert("Could not log out. Check your connection and try again.");
  }

  if (session) {
    return <App key={session.user.id} email={session.user.email} onLogout={logout} />;
  }
  if (!supabase) return <p className="p-8">Configure Supabase in frontend/.env and restart Vite.</p>;
  if (session === undefined) return <p className="p-8">Checking session…</p>;

  const action = signup ? "Create account" : "Log in";
  return (
    <main className="ml-shell grid min-h-screen place-items-center p-5">
      <form onSubmit={submit} className="ml-panel w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
        <p className="text-xl font-extrabold">Match<span className="ml-accent-text">Ledger</span></p>
        <h1 className="text-3xl font-bold">{action}</h1>
        <label className="block text-sm font-semibold">
          Email
          <input className="ml-search-field mt-2 w-full rounded-xl border border-slate-300 p-3" name="email" type="email" autoComplete="email" required />
        </label>
        <label className="block text-sm font-semibold">
          Password
          <input className="ml-search-field mt-2 w-full rounded-xl border border-slate-300 p-3" name="password" type="password"
            autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : 1} required />
          {signup && <span className="text-xs font-normal">Use at least 8 characters.</span>}
        </label>
        {message && <p role="status" className="text-sm">{message}</p>}
        <button disabled={busy} className="ml-primary-button w-full rounded-xl p-3 font-semibold disabled:opacity-60">
          {busy ? "Please wait…" : action}
        </button>
        <button type="button" disabled={busy} className="ml-accent-text w-full text-sm font-semibold hover:underline"
          onClick={() => { setSignup(!signup); setMessage(""); }}>
          {signup ? "Already registered? Log in" : "New to MatchLedger? Sign up"}
        </button>
      </form>
    </main>
  );
}
