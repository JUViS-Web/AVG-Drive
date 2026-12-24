(() => {
  const label = document.getElementById("db-label");
  const dot = document.getElementById("db-dot");
  const connection = document.querySelector(".connection");
  const connectionLabel = document.getElementById("connection-label");

  const setStatus = (message, online = false) => {
    if (label) label.textContent = message;
    if (dot) dot.classList.toggle("online", online);
    if (connection) connection.classList.toggle("online", online);
    if (connectionLabel) connectionLabel.textContent = online ? "AVG-SYSTEM VERBUNDEN" : "DATENBANK NICHT VERFÜGBAR";
  };

  const loadSdk = () => new Promise((resolve, reject) => {
    if (window.supabase?.createClient) return resolve();
    const sources = [
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js",
      "https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js"
    ];
    let index = 0;
    let settled = false;
    let timer;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      error ? reject(error) : resolve();
    };
    const tryNext = () => {
      if (window.supabase?.createClient) return finish();
      if (index >= sources.length) return finish(new Error("Supabase-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung oder CDN-Zugriff prüfen."));
      const script = document.createElement("script");
      script.src = sources[index++];
      script.async = true;
      script.onload = () => window.supabase?.createClient
        ? finish()
        : tryNext();
      script.onerror = () => tryNext();
      document.head.appendChild(script);
    };
    timer = window.setTimeout(() => finish(new Error("Zeitüberschreitung beim Laden der Supabase-Bibliothek.")), 20000);
    tryNext();
  });

  window.avgDatabaseReady = (async () => {
    try {
      if (!window.AVG_SUPABASE_CONFIG?.url || !window.AVG_SUPABASE_CONFIG?.publishableKey) {
        throw new Error("Die AVG-Datenbankkonfiguration fehlt.");
      }
      setStatus("Supabase-Bibliothek wird geladen …");
      await loadSdk();
      const { url, publishableKey } = window.AVG_SUPABASE_CONFIG;
      window.avgSupabase = window.supabase.createClient(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: { "X-Client-Info": "avg-drive-browser" } }
      });

      setStatus("Verbindung zur AVG-Datenbank wird geprüft …");
      const check = await Promise.race([
        window.avgSupabase.from("avg_operators").select("id,short_name").eq("slug", "avg").maybeSingle(),
        new Promise((_, reject) => window.setTimeout(() => reject(new Error("Die Datenbank antwortet nicht rechtzeitig.")), 15000))
      ]);
      if (check.error) throw check.error;
      if (!check.data?.id) throw new Error("Der AVG-Unternehmensdatensatz wurde nicht gefunden.");
      window.avgOperatorId = check.data.id;
      window.avgDatabaseError = null;
      setStatus("Verbindung zur AVG-Datenbank hergestellt.", true);
      return true;
    } catch (error) {
      console.error("AVG Drive database connection:", error);
      window.avgDatabaseError = error?.message || String(error);
      setStatus("Datenbankverbindung fehlgeschlagen.");
      return false;
    }
  })();
})();