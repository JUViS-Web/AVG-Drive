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

  if (!window.AVG_SUPABASE_CONFIG || !window.supabase?.createClient) {
    setStatus("Supabase konnte nicht geladen werden.");
    window.avgDatabaseReady = Promise.resolve(false);
    return;
  }

  const { url, publishableKey } = window.AVG_SUPABASE_CONFIG;
  window.avgSupabase = window.supabase.createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  window.avgDatabaseReady = (async () => {
    try {
      const { data, error } = await window.avgSupabase
        .from("avg_operators")
        .select("id, short_name")
        .eq("slug", "avg")
        .single();
      if (error) throw error;
      if (!data) throw new Error("AVG-Unternehmensdatensatz fehlt.");
      window.avgOperatorId = data.id;
      setStatus("Verbindung zur AVG-Datenbank hergestellt.", true);
      return true;
    } catch (error) {
      console.error("AVG Drive database connection:", error);
      setStatus("Datenbankverbindung fehlgeschlagen.");
      return false;
    }
  })();
})();