import "dotenv/config";
import { z } from "zod";

export default async function requireUser(req, res, next) {
  const token = /^Bearer ([^\s]+)$/i.exec(req.get("authorization") || "")?.[1];
  const reject = () => res.status(401).json({ success: false, message: "Please log in again." });
  if (!token) return reject();

  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error();
    const response = await fetch(new URL("/auth/v1/user", SUPABASE_URL), {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(8000)
    });
    if ([401, 403].includes(response.status)) return reject();
    if (!response.ok) throw new Error();
    const user = await response.json();
    if (!z.uuid().safeParse(user.id).success || user.is_anonymous || !user.email) return reject();
    req.userId = user.id;
  } catch {
    return res.status(503).json({ success: false, message: "Authentication unavailable. Try again later." });
  }
  next();
}
