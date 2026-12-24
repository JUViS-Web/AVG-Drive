(() => {
  const form = document.getElementById("login-form");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const button = document.getElementById("login-button");
  const message = document.getElementById("form-message");
  const toggle = document.getElementById("toggle-password");
  const clock = document.getElementById("top-clock");

  const updateClock = () => {
    if (clock) clock.textContent = new Intl.DateTimeFormat("de-DE", {
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).format(new Date());
  };
  updateClock();
  window.setInterval(updateClock, 1000);

  toggle?.addEventListener("click", () => {
    const visible = passwordInput.type === "text";
    passwordInput.type = visible ? "password" : "text";
    toggle.textContent = visible ? "ANZEIGEN" : "VERBERGEN";
    toggle.setAttribute("aria-label", visible ? "Passwort anzeigen" : "Passwort verbergen");
  });

  const showMessage = (text, type = "") => {
    message.textContent = text;
    message.className = "form-message" + (type ? " " + type : "");
  };

  form?.addEventListener("submit", async event => {
    event.preventDefault();
    showMessage("");

    if (!window.avgSupabase) {
      showMessage("Keine Verbindung zur AVG-Datenbank. Bitte später erneut versuchen.");
      return;
    }

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!email || !password) {
      showMessage("Bitte E-Mail-Adresse und Passwort eingeben.");
      return;
    }

    button.disabled = true;
    button.querySelector("span").textContent = "ANMELDUNG LÄUFT …";

    try {
      const { data, error } = await window.avgSupabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data?.user) throw new Error("Die Anmeldung konnte nicht bestätigt werden.");

      showMessage("Anmeldung erfolgreich. Fahrerarbeitsplatz wird vorbereitet.", "success");
      button.querySelector("span").textContent = "ANGEMELDET";
      // The authenticated session is shared with AVG Manager through the AVG Supabase project.
      // Driver profile, vehicle assignment and permission checks will be connected in the next stage.
      form.querySelectorAll("input,button").forEach(element => { element.disabled = true; });
      const heading = document.querySelector(".login-heading p");
      if (heading) heading.textContent = "Angemeldet als " + (data.user.email || "AVG-Konto");
      const loginTitle = document.getElementById("login-title");
      if (loginTitle) loginTitle.textContent = "Anmeldung bestätigt";
    } catch (error) {
      console.error("AVG Drive login:", error);
      const text = error?.message || "Unbekannter Anmeldefehler.";
      showMessage(text.includes("Invalid login credentials")
        ? "E-Mail-Adresse oder Passwort ist nicht korrekt."
        : "Anmeldung fehlgeschlagen: " + text);
      button.disabled = false;
      button.querySelector("span").textContent = "AM SYSTEM ANMELDEN";
    }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(error => {
      console.warn("Service Worker konnte nicht registriert werden:", error);
    }));
  }
})();
