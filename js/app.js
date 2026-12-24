(() => {
  // Shared demonstration PIN: simulation access gate, not production authentication.
  const SIMULATION_PIN = "1803";
  const $ = id => document.getElementById(id);
  const form = $("login-form");
  const pinInput = $("pin");
  const loginButton = $("login-button");
  const message = $("form-message");
  const toggle = $("toggle-pin");
  const clock = $("top-clock");

  const state = { vehicles: [], selectedMode: "bus", selectedVehicle: null, lineNames: new Map() };
  const statusLabels = {
    available: "Einsatzbereit",
    in_service: "Im Einsatz",
    maintenance: "In Wartung",
    out_of_service: "Außer Betrieb",
    retired: "Ausgemustert"
  };
  const typeLabels = {
    solo: "Solobus",
    articulated: "Gelenkbus",
    electric_solo: "Elektro-Solobus",
    electric_articulated: "Elektro-Gelenkbus",
    low_floor: "Niederflur",
    multi_section: "Mehrteilig",
    short_tram: "Kurzzug"
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const fleetNumber = value => Number(value) >= 201 ? String(value) : String(value ?? "").padStart(3, "0");

  const updateClock = () => {
    if (clock) clock.textContent = new Intl.DateTimeFormat("de-DE", {
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).format(new Date());
  };
  updateClock();
  window.setInterval(updateClock, 1000);

  const showMessage = (target, text, type = "") => {
    target.textContent = text;
    target.className = "form-message" + (type ? " " + type : "");
  };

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

  form?.addEventListener("submit", async event => {
    event.preventDefault();
    showMessage(message, "");
    if (pinInput.value !== SIMULATION_PIN) {
      showMessage(message, pinInput.value.length === 4
        ? "Der eingegebene PIN ist nicht korrekt."
        : "Bitte den vierstelligen PIN eingeben.");
      pinInput.value = "";
      pinInput.focus();
      return;
    }

    loginButton.disabled = true;
    loginButton.querySelector("span").textContent = "FAHRZEUGE WERDEN GELADEN …";
    $("login-title").textContent = "PIN bestätigt";
    $("login-subtitle").textContent = "Bitte wählen Sie jetzt Ihr Fahrzeug.";
    form.hidden = true;
    $("vehicle-selection").hidden = false;
    await loadVehicles();
  });

  async function loadVehicles() {
    const loadStatus = $("vehicle-load-status");
    const list = $("vehicle-list");
    if (!window.avgSupabase) {
      loadStatus.textContent = "Keine Datenbankverbindung.";
      list.innerHTML = '<div class="vehicle-empty">Der Fahrzeugbestand kann ohne Verbindung zur AVG-Datenbank nicht geladen werden.</div>';
      return;
    }

    loadStatus.textContent = "Fahrzeugbestand wird aus AVG Manager geladen …";
    try {
      const { data, error } = await window.avgSupabase
        .from("avg_vehicles")
        .select("id,fleet_number,mode,vehicle_type,status")
        .eq("status", "available")
        .in("mode", ["bus", "tram"])
        .order("fleet_number");
      if (error) throw error;

      state.vehicles = data || [];
      state.selectedVehicle = null;
      $("confirm-vehicle").disabled = true;
      $("selected-vehicle-summary").hidden = true;
      $("ready-counter").textContent = state.vehicles.length + " FAHRZEUGE";
      $("bus-count").textContent = state.vehicles.filter(vehicle => vehicle.mode === "bus").length;
      $("tram-count").textContent = state.vehicles.filter(vehicle => vehicle.mode === "tram").length;

      // Existing AVG Manager trip assignments are retained and shown as context.
      const vehicleIds = state.vehicles.map(vehicle => vehicle.id);
      if (vehicleIds.length) {
        const tripsResult = await window.avgSupabase.from("avg_trips")
          .select("vehicle_id,line_id,status")
          .in("vehicle_id", vehicleIds)
          .neq("status", "cancelled")
          .neq("status", "completed");
        if (tripsResult.error) throw tripsResult.error;

        const lineIds = [...new Set((tripsResult.data || []).map(trip => trip.line_id).filter(Boolean))];
        if (lineIds.length) {
          const linesResult = await window.avgSupabase.from("avg_lines")
            .select("id,line_number")
            .in("id", lineIds);
          if (linesResult.error) throw linesResult.error;
          state.lineNames = new Map((linesResult.data || []).map(line => [line.id, String(line.line_number)]));
        }
        const byVehicle = new Map();
        (tripsResult.data || []).forEach(trip => {
          if (!byVehicle.has(trip.vehicle_id)) byVehicle.set(trip.vehicle_id, new Set());
          const lineNumber = state.lineNames.get(trip.line_id);
          if (lineNumber) byVehicle.get(trip.vehicle_id).add(lineNumber);
        });
        state.vehicles.forEach(vehicle => {
          vehicle.assignedLines = [...(byVehicle.get(vehicle.id) || [])].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
        });
      }
      loadStatus.textContent = state.vehicles.length
        ? "Nur aktuell einsatzbereite Fahrzeuge werden angezeigt."
        : "Aktuell sind keine einsatzbereiten Fahrzeuge vorhanden.";
      renderVehicles();
    } catch (error) {
      console.error("AVG Drive vehicle selection:", error);
      loadStatus.textContent = "Fahrzeugbestand konnte nicht geladen werden.";
      list.innerHTML = '<div class="vehicle-empty">Fehler beim Laden der Fahrzeuge: ' + escapeHtml(error.message) + '</div>';
    }
  }

  function renderVehicles() {
    const vehicles = state.vehicles.filter(vehicle => vehicle.mode === state.selectedMode);
    document.querySelectorAll(".mode-tab").forEach(tab => {
      tab.classList.toggle("active", tab.dataset.mode === state.selectedMode);
      tab.setAttribute("aria-pressed", String(tab.dataset.mode === state.selectedMode));
    });
    if (!vehicles.length) {
      $("vehicle-list").innerHTML = '<div class="vehicle-empty">Keine einsatzbereiten ' +
        (state.selectedMode === "bus" ? "Busse" : "Straßenbahnen") + ' vorhanden.</div>';
      return;
    }

    $("vehicle-list").innerHTML = vehicles.map(vehicle => {
      const selected = state.selectedVehicle?.id === vehicle.id;
      const lines = vehicle.assignedLines?.length
        ? '<div class="vehicle-assigned-lines"><span>LINIEN</span>' +
          vehicle.assignedLines.map(line => '<b>' + escapeHtml(line) + '</b>').join("") + '</div>'
        : '<div class="vehicle-assigned-lines unassigned"><span>KEINE LINIE ZUGEORDNET</span></div>';
      return '<button type="button" class="vehicle-option' + (selected ? ' selected' : '') +
        '" data-vehicle-id="' + escapeHtml(vehicle.id) + '" aria-pressed="' + selected + '">' +
        '<span class="vehicle-option-main"><span class="vehicle-number">' + escapeHtml(fleetNumber(vehicle.fleet_number)) +
        '</span><span class="vehicle-option-copy"><strong>' + escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") +
        '</strong><small>' + (vehicle.mode === "bus" ? "BUS" : "STRASSENBAHN") + '</small></span>' +
        '<span class="vehicle-status"><i></i>' + escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</span></span>' +
        lines + '</button>';
    }).join("");

    $("vehicle-list").querySelectorAll("[data-vehicle-id]").forEach(button => {
      button.addEventListener("click", () => selectVehicle(button.dataset.vehicleId));
    });
  }

  function selectVehicle(id) {
    const vehicle = state.vehicles.find(item => item.id === id);
    if (!vehicle) return;
    state.selectedVehicle = vehicle;
    $("confirm-vehicle").disabled = false;
    $("selected-vehicle-summary").hidden = false;
    $("selected-vehicle-summary").innerHTML =
      '<span>GEWÄHLTES FAHRZEUG</span><strong>Wagen ' + escapeHtml(fleetNumber(vehicle.fleet_number)) +
      '</strong><small>' + escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") +
      ' · ' + escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</small>';
    showMessage($("vehicle-feedback"), "");
    renderVehicles();
  }

  document.querySelectorAll(".mode-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      state.selectedMode = tab.dataset.mode;
      state.selectedVehicle = null;
      $("confirm-vehicle").disabled = true;
      $("selected-vehicle-summary").hidden = true;
      renderVehicles();
    });
  });

  $("confirm-vehicle")?.addEventListener("click", () => {
    const vehicle = state.selectedVehicle;
    if (!vehicle) return;
    sessionStorage.setItem("avgDriveVehicle", JSON.stringify({
      id: vehicle.id, fleet_number: vehicle.fleet_number, mode: vehicle.mode,
      vehicle_type: vehicle.vehicle_type, status: vehicle.status
    }));
    $("login-layout").hidden = true;
    $("driver-workspace").hidden = false;
    $("workspace-vehicle").innerHTML =
      '<div class="workspace-vehicle-icon">' + (vehicle.mode === "bus" ? "B" : "T") + '</div>' +
      '<div><span>' + (vehicle.mode === "bus" ? "BUS" : "STRASSENBAHN") + ' · ' +
      escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</span><h1>Wagen ' +
      escapeHtml(fleetNumber(vehicle.fleet_number)) + '</h1><p>' +
      escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") + '</p></div>';
  });

  $("change-vehicle")?.addEventListener("click", () => {
    sessionStorage.removeItem("avgDriveVehicle");
    $("driver-workspace").hidden = true;
    $("login-layout").hidden = false;
    $("vehicle-selection").hidden = false;
    $("login-title").textContent = "Fahrzeug wechseln";
    $("login-subtitle").textContent = "Wählen Sie ein anderes einsatzbereites Fahrzeug.";
    state.selectedVehicle = null;
    $("selected-vehicle-summary").hidden = true;
    $("confirm-vehicle").disabled = true;
    renderVehicles();
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(error => {
      console.warn("AVG Drive service worker:", error);
    }));
  }
})();
