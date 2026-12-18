import app from "./app.js";
const PORT = process.env.PORT || 5000;
app.listen(PORT, "127.0.0.1", () => {
  console.log(`MatchLedger local API: http://localhost:${PORT}`);
});
