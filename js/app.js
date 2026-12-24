(() => {
  // Shared demonstration PIN for the AVG Drive simulation.
  // This is an application-entry convenience, not production-grade authentication.
  const SIMULATION_PIN = "1803";
  const form = document.getElementById("login-form");
  const pinInput = document.getElementById("pin");
  const button = document.getElementById("login-button");
  const message = document.getElementById("form-message");
  const toggle = document.getElementById("toggle-pin");
  const clock = document.getElementById("top-clock");

  const updateClock = () => {
    if (clock) clock.textContent = new Intl.DateTimeFormat("de-DE", {
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).format(new Date());
  };
  updateClock();
  window.setInterval(updateClock, 1000);

  toggle?.addEventListener("click", () => {
    const visible = pinInput.type === "text";
    pinInput.type = visible ? "password" : "text";
    toggle.textContent = visible ? "ANZEIGEN" : "VERBERGEN";
    toggle.setAttribute("aria-label", visible ? "PIN anzeigen" : "PIN verbergen");
    pinInput.focus();
  });

  pinInput?.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/[^0-9]/g, "").slice(0, 4);
    message.textContent = "";
    message.className = "form-message";
  });

  const showMessage = (text, type = "") => {
    message.textContent = text;
    message.className = "form-message" + (type ? " " + type : "");
  };

  form?.addEventListener("submit", event => {
    event.preventDefault();
    showMessage("");

    if (pinInput.value.length !== 4) {
      showMessage("Bitte den vierstelligen PIN eingeben.");
      pinInput.focus();
      return;
    }

    button.disabled = true;
    button.querySelector("span").textContent = "PIN WIRD GEPRÜFT …";

    if (pinInput.value !== SIMULATION_PIN) {
      showMessage("Der eingegebene PIN ist nicht korrekt.");
      pinInput.value = "";
      pinInput.focus();
      button.disabled = false;
      button.querySelector("span").textContent = "FAHRERANMELDUNG STARTEN";
      return;
    }

    sessionStorage.setItem("avgDrivePinAccepted", "true");
    showMessage("PIN korrekt. Fahrerarbeitsplatz wird vorbereitet.", "success");
    button.querySelector("span").textContent = "PIN BESTÄTIGT";
    document.getElementById("login-title").textContent = "Anmeldung bestätigt";
    document.querySelector(".login-heading p").textContent = "Der Simulationszugang wurde freigegeben.";
    form.querySelectorAll("input,button").forEach(element => { element.disabled = true; });
  });
})();
