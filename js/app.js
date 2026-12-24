(() => {
  // Gemeinsamer Simulations-PIN; kein produktives Authentifizierungsverfahren.
  const SIMULATION_PIN = "1803";
  const DEFAULT_OPERATING_DATE = "2027-01-04";
  const $ = id => document.getElementById(id);
  const form = $("login-form");
  const pinInput = $("pin");
  const loginButton = $("login-button");
  const message = $("form-message");
  const toggle = $("toggle-pin");
  const clock = $("top-clock");

  const state = {
    operatorId: null,
    vehicles: [],
    selectedMode: "bus",
    selectedVehicle: null,
    selectedTrip: null,
    trips: [],
    calendars: [],
    lines: new Map(),
    stops: new Map(),
    tripStops: new Map(),
    duty: null,
    activeTrip: null
  };
  const statusLabels = {
    available: "Einsatzbereit", in_service: "Im Einsatz",
    maintenance: "In Wartung", out_of_service: "Außer Betrieb", retired: "Ausgemustert"
  };
  const typeLabels = {
    solo: "Solobus", articulated: "Gelenkbus", electric_solo: "Elektro-Solobus",
    electric_articulated: "Elektro-Gelenkbus", low_floor: "Niederflur", multi_section: "Mehrteilig", short_tram: "Kurzzug"
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const fleetNumber = value => Number(value) >= 201 ? String(value) : String(value ?? "").padStart(3, "0");
  const formatTime = value => value ? String(value).slice(0, 5) : "—";
  const formatDate = value => new Intl.DateTimeFormat("de-DE", { dateStyle: "long" }).format(new Date(value + "T12:00:00"));
  const localDateISO = date => {
    const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  };
  const setFeedback = (id, text, type = "") => {
    const target = $(id);
    target.textContent = text;
    target.className = "form-message" + (type ? " " + type : "");
  };

  const updateClock = () => {
    if (clock) clock.textContent = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date());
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
    setFeedback("form-message", "");
  });

  form?.addEventListener("submit", async event => {
    event.preventDefault();
    setFeedback("form-message", "");
    if (pinInput.value !== SIMULATION_PIN) {
      setFeedback("form-message", pinInput.value.length === 4 ? "Der eingegebene PIN ist nicht korrekt." : "Bitte den vierstelligen PIN eingeben.");
      pinInput.value = "";
      pinInput.focus();
      return;
    }
    loginButton.disabled = true;
    loginButton.querySelector("span").textContent = "VERBINDUNG WIRD HERGESTELLT …";
    try {
      if (!window.avgDatabaseReady || typeof window.avgDatabaseReady.then !== "function") {
        throw new Error("Die Datenbankinitialisierung wurde nicht gestartet. Bitte Seite neu laden.");
      }
      const ready = await Promise.race([
        window.avgDatabaseReady,
        new Promise((_, reject) => window.setTimeout(() => reject(new Error("Zeitüberschreitung beim Verbindungsaufbau.")), 15000))
      ]);
      if (!ready || !window.avgOperatorId || !window.avgSupabase) {
        throw new Error(window.avgDatabaseError || "Die Verbindung zur AVG-Datenbank konnte nicht hergestellt werden.");
      }
      state.operatorId = window.avgOperatorId;
      $("login-title").textContent = "PIN bestätigt";
      $("login-subtitle").textContent = "Bitte wählen Sie jetzt Ihr Fahrzeug.";
      form.hidden = true;
      $("vehicle-selection").hidden = false;
      loginButton.disabled = false;
      await loadVehicles();
    } catch (error) {
      console.error("AVG Drive login:", error);
      loginButton.disabled = false;
      loginButton.querySelector("span").textContent = "ERNEUT VERBINDEN";
      setFeedback("form-message", "Anmeldung nicht möglich: " + error.message);
    }
  });

  async function loadVehicles() {
    const loadStatus = $("vehicle-load-status"), list = $("vehicle-list");
    loadStatus.textContent = "Fahrzeugbestand wird aus AVG Manager geladen …";
    try {
      const { data, error } = await window.avgSupabase.from("avg_vehicles")
        .select("id,operator_id,fleet_number,mode,vehicle_type,status")
        .eq("operator_id", state.operatorId).eq("status", "available")
        .in("mode", ["bus", "tram"]).order("fleet_number");
      if (error) throw error;
      state.vehicles = data || [];
      state.selectedVehicle = null;
      $("confirm-vehicle").disabled = true;
      $("selected-vehicle-summary").hidden = true;
      $("ready-counter").textContent = state.vehicles.length + " FAHRZEUGE";
      $("bus-count").textContent = state.vehicles.filter(v => v.mode === "bus").length;
      $("tram-count").textContent = state.vehicles.filter(v => v.mode === "tram").length;

      const vehicleIds = state.vehicles.map(v => v.id);
      if (vehicleIds.length) {
        const { data: assignments, error: tripError } = await window.avgSupabase.from("avg_trips")
          .select("vehicle_id,line_id,status").eq("operator_id", state.operatorId)
          .in("vehicle_id", vehicleIds).neq("status", "cancelled");
        if (tripError) throw tripError;
        const lineIds = [...new Set((assignments || []).map(t => t.line_id).filter(Boolean))];
        if (lineIds.length) {
          const { data: lines, error: lineError } = await window.avgSupabase.from("avg_lines")
            .select("id,line_number").eq("operator_id", state.operatorId).in("id", lineIds);
          if (lineError) throw lineError;
          const lineMap = new Map((lines || []).map(l => [l.id, String(l.line_number)]));
          state.vehicles.forEach(v => {
            v.assignedLines = [...new Set((assignments || []).filter(t => t.vehicle_id === v.id)
              .map(t => lineMap.get(t.line_id)).filter(Boolean))].sort((a,b) => a.localeCompare(b,"de",{numeric:true}));
          });
        }
      }
      loadStatus.textContent = state.vehicles.length
        ? "Nur aktuell fahrbereite Fahrzeuge werden angezeigt. Zugeordnete Linien bleiben auswählbar."
        : "Aktuell sind keine einsatzbereiten Fahrzeuge vorhanden.";
      renderVehicles();
    } catch (error) {
      console.error("AVG Drive vehicle selection:", error);
      loadStatus.textContent = "Fahrzeugbestand konnte nicht geladen werden.";
      list.innerHTML = '<div class="vehicle-empty">Fehler beim Laden: ' + escapeHtml(error.message) + '</div>';
    }
  }

  function renderVehicles() {
    const vehicles = state.vehicles.filter(v => v.mode === state.selectedMode);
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
        ? '<div class="vehicle-assigned-lines"><span>ZUGEORDNETE LINIEN</span>' + vehicle.assignedLines.map(line => '<b>' + escapeHtml(line) + '</b>').join("") + '</div>'
        : '<div class="vehicle-assigned-lines unassigned"><span>KEINE LINENZUORDNUNG HINTERLEGT</span></div>';
      return '<button type="button" class="vehicle-option' + (selected ? ' selected' : '') +
        '" data-vehicle-id="' + escapeHtml(vehicle.id) + '" aria-pressed="' + selected + '">' +
        '<span class="vehicle-option-main"><span class="vehicle-number">' + escapeHtml(fleetNumber(vehicle.fleet_number)) +
        '</span><span class="vehicle-option-copy"><strong>' + escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") +
        '</strong><small>' + (vehicle.mode === "bus" ? "BUS" : "STRASSENBAHN") + '</small></span>' +
        '<span class="vehicle-status"><i></i>' + escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</span></span>' +
        lines + '</button>';
    }).join("");
    $("vehicle-list").querySelectorAll("[data-vehicle-id]").forEach(button => button.addEventListener("click", () => selectVehicle(button.dataset.vehicleId)));
  }

  function selectVehicle(id) {
    const vehicle = state.vehicles.find(v => v.id === id);
    if (!vehicle) return;
    state.selectedVehicle = vehicle;
    $("confirm-vehicle").disabled = false;
    $("selected-vehicle-summary").hidden = false;
    $("selected-vehicle-summary").innerHTML = '<span>GEWÄHLTES FAHRZEUG</span><strong>Wagen ' +
      escapeHtml(fleetNumber(vehicle.fleet_number)) + '</strong><small>' +
      escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") + ' · ' +
      escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</small>';
    setFeedback("vehicle-feedback", "");
    renderVehicles();
  }

  document.querySelectorAll(".mode-tab").forEach(tab => tab.addEventListener("click", () => {
    state.selectedMode = tab.dataset.mode;
    state.selectedVehicle = null;
    $("confirm-vehicle").disabled = true;
    $("selected-vehicle-summary").hidden = true;
    renderVehicles();
  }));

  $("confirm-vehicle")?.addEventListener("click", async () => {
    const vehicle = state.selectedVehicle;
    if (!vehicle) return;
    $("login-layout").hidden = true;
    $("driver-workspace").hidden = false;
    $("workspace-vehicle").innerHTML = '<div class="workspace-vehicle-icon">' + (vehicle.mode === "bus" ? "B" : "T") +
      '</div><div><span>' + (vehicle.mode === "bus" ? "BUS" : "STRASSENBAHN") + ' · ' +
      escapeHtml(statusLabels[vehicle.status] || vehicle.status) + '</span><h1>Wagen ' +
      escapeHtml(fleetNumber(vehicle.fleet_number)) + '</h1><p>' +
      escapeHtml(typeLabels[vehicle.vehicle_type] || vehicle.vehicle_type || "Fahrzeug") + '</p></div>';
    $("operating-date").value = DEFAULT_OPERATING_DATE;
    await loadVehicleDutyAndTrips();
  });

  function calendarMatches(calendar, dateString) {
    if (!calendar) return false;
    if (calendar.valid_from && dateString < calendar.valid_from) return false;
    if (calendar.valid_until && dateString > calendar.valid_until) return false;
    const date = new Date(dateString + "T12:00:00");
    const weekday = date.getDay() === 0 ? 7 : date.getDay();
    if (calendar.service_type !== "daily" && !(calendar.weekdays || []).includes(weekday)) return false;
    const exceptions = Array.isArray(calendar.exceptions) ? calendar.exceptions : [];
    const exception = exceptions.find(item => item && (item.date === dateString || item.day === dateString));
    if (exception?.active === false || exception?.cancelled === true) return false;
    return true;
  }

  async function loadVehicleDutyAndTrips() {
    const vehicle = state.selectedVehicle;
    if (!vehicle) return;
    const date = $("operating-date").value;
    if (!date) return;
    $("trip-list").innerHTML = '<div class="vehicle-empty">Umlaufdaten werden geladen …</div>';
    $("trip-count").textContent = "…";
    $("start-trip").disabled = true;
    $("selected-trip-summary").hidden = true;
    state.selectedTrip = null;
    state.trips = [];
    state.tripStops.clear();

    try {
      const [calendarResult, tripResult, dutyResult] = await Promise.all([
        window.avgSupabase.from("avg_service_calendars")
          .select("id,name,service_type,weekdays,valid_from,valid_until,exceptions,includes_public_holidays")
          .eq("operator_id", state.operatorId),
        window.avgSupabase.from("avg_trips")
          .select("id,operator_id,line_id,calendar_id,vehicle_id,trip_number,direction,scheduled_departure_time,scheduled_arrival_time,status,service_note_rule,service_note_text")
          .eq("operator_id", state.operatorId).eq("vehicle_id", vehicle.id)
          .in("status", ["planned", "running"]).order("scheduled_departure_time"),
        window.avgSupabase.from("avg_duties")
          .select("id,start_time,end_time,duty_type,status")
          .eq("operator_id", state.operatorId).eq("vehicle_id", vehicle.id)
          .eq("duty_date", date).eq("duty_type", "driving")
      ]);
      if (calendarResult.error) throw calendarResult.error;
      if (tripResult.error) throw tripResult.error;
      if (dutyResult.error) throw dutyResult.error;

      state.calendars = calendarResult.data || [];
      const activeCalendars = state.calendars.filter(calendar => calendarMatches(calendar, date));
      const activeCalendarIds = new Set(activeCalendars.map(calendar => calendar.id));
      state.trips = (tripResult.data || []).filter(trip => trip.calendar_id && activeCalendarIds.has(trip.calendar_id));
      state.duty = (dutyResult.data || []).sort((a,b) => String(a.start_time).localeCompare(String(b.start_time)))[0] || null;

      const lineIds = [...new Set(state.trips.map(t => t.line_id))];
      if (lineIds.length) {
        const { data, error } = await window.avgSupabase.from("avg_lines")
          .select("id,line_number,name,mode,status,direction_1_name,direction_2_name")
          .eq("operator_id", state.operatorId).in("id", lineIds);
        if (error) throw error;
        state.lines = new Map((data || []).map(line => [line.id, line]));
        state.trips = state.trips.filter(trip => state.lines.get(trip.line_id)?.status === "active");
      }

      if (state.trips.length) {
        const { data: tripStops, error: stopError } = await window.avgSupabase.from("avg_trip_stops")
          .select("trip_id,stop_id,stop_sequence,scheduled_arrival_time,scheduled_departure_time")
          .in("trip_id", state.trips.map(t => t.id)).order("stop_sequence");
        if (stopError) throw stopError;
        const stopIds = [...new Set((tripStops || []).map(s => s.stop_id))];
        if (stopIds.length) {
          const { data: stops, error: namesError } = await window.avgSupabase.from("avg_stops")
            .select("id,name,public_code").eq("operator_id", state.operatorId).in("id", stopIds);
          if (namesError) throw namesError;
          state.stops = new Map((stops || []).map(stop => [stop.id, stop]));
        }
        state.tripStops = new Map();
        (tripStops || []).forEach(stop => {
          if (!state.tripStops.has(stop.trip_id)) state.tripStops.set(stop.trip_id, []);
          state.tripStops.get(stop.trip_id).push({ ...stop, stop: state.stops.get(stop.stop_id) });
        });
      }

      const day = new Date(date + "T12:00:00").getDay();
      $("service-day-label").textContent = day === 0 ? "Sonn- und Feiertagsfahrplan" : day === 6 ? "Samstagsfahrplan" : "Werktagsfahrplan";
      $("service-day-indicator").textContent = formatDate(date).toUpperCase();
      if (state.duty) {
        $("duty-summary").innerHTML = '<span>DIENSTZUORDNUNG</span><strong>' +
          escapeHtml(new Date(state.duty.start_time).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})) +
          ' – ' + escapeHtml(new Date(state.duty.end_time).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})) +
          '</strong><small>' + escapeHtml(state.duty.status) + '</small>';
      } else {
        $("duty-summary").innerHTML = '<span>FAHRZEUGUMLAUF</span><strong>' +
          escapeHtml(state.trips.length + " zugeordnete Fahrten") +
          '</strong><small>Keine separate Dienstzuordnung für diesen Betriebstag hinterlegt.</small>';
      }

      $("trip-count").textContent = state.trips.length + " FAHRTEN";
      if (!activeCalendars.length) {
        $("trip-list").innerHTML = '<div class="vehicle-empty">Für ' + escapeHtml(formatDate(date)) +
          ' ist in AVG Manager kein gültiger Fahrplan hinterlegt. Der reguläre Werktagsfahrplan ist laut Datenbank ab 01.01.2027 gültig. Bitte einen anderen Betriebstag auswählen.</div>';
      } else if (!state.trips.length) {
        $("trip-list").innerHTML = '<div class="vehicle-empty">Für dieses Fahrzeug sind an diesem Betriebstag keine offenen Fahrten im Fahrplan zugeordnet.</div>';
      } else {
        renderTrips();
      }
    } catch (error) {
      console.error("AVG Drive trip selection:", error);
      $("trip-list").innerHTML = '<div class="vehicle-empty">Umlauf konnte nicht geladen werden: ' + escapeHtml(error.message) + '</div>';
      setFeedback("trip-feedback", "Fehler beim Laden der Fahrten.");
    }
  }

  function tripEndpoints(trip) {
    const stops = state.tripStops.get(trip.id) || [];
    const first = stops[0]?.stop?.name || "Start unbekannt";
    const last = stops[stops.length - 1]?.stop?.name || "Ziel unbekannt";
    return { first, last };
  }

  function renderTrips() {
    const list = $("trip-list");
    list.innerHTML = state.trips.map((trip, index) => {
      const line = state.lines.get(trip.line_id) || {};
      const endpoints = tripEndpoints(trip);
      const direction = trip.direction === 2 ? line.direction_2_name : line.direction_1_name;
      const selected = state.selectedTrip?.id === trip.id;
      const running = trip.status === "running";
      return '<button type="button" class="trip-option' + (selected ? ' selected' : '') + (running ? ' trip-running' : '') +
        '" data-trip-id="' + escapeHtml(trip.id) + '" aria-pressed="' + selected + '">' +
        '<span class="trip-sequence">' + String(index + 1).padStart(2,"0") + '</span>' +
        '<span class="trip-times"><strong>' + escapeHtml(formatTime(trip.scheduled_departure_time)) +
        '</strong><small>' + escapeHtml(formatTime(trip.scheduled_arrival_time)) + '</small></span>' +
        '<span class="trip-main"><strong>Linie ' + escapeHtml(line.line_number || "—") + '</strong>' +
        '<small>' + escapeHtml(direction || (endpoints.first + " → " + endpoints.last)) + '</small>' +
        '<em>' + escapeHtml(endpoints.first) + ' → ' + escapeHtml(endpoints.last) + '</em>' +
        '<i>' + escapeHtml(trip.trip_number || "Fahrt ohne Nummer") + '</i></span>' +
        '<span class="trip-state">' + (running ? "LÄUFT" : "GEPLANT") + '</span></button>';
    }).join("");
    list.querySelectorAll("[data-trip-id]").forEach(button => button.addEventListener("click", () => selectTrip(button.dataset.tripId)));
  }

  function selectTrip(id) {
    const trip = state.trips.find(item => item.id === id);
    if (!trip || trip.status === "running") return;
    state.selectedTrip = trip;
    const line = state.lines.get(trip.line_id) || {};
    const endpoints = tripEndpoints(trip);
    $("selected-trip-summary").hidden = false;
    $("selected-trip-summary").innerHTML = '<span>GEWÄHLTE FAHRT</span><strong>Linie ' +
      escapeHtml(line.line_number || "—") + ' · ' + escapeHtml(trip.trip_number || "") +
      '</strong><small>' + escapeHtml(formatTime(trip.scheduled_departure_time)) + ' Uhr ab ' +
      escapeHtml(endpoints.first) + ' · Ankunft ' + escapeHtml(formatTime(trip.scheduled_arrival_time)) +
      ' Uhr in ' + escapeHtml(endpoints.last) + '</small>';
    $("start-trip").disabled = false;
    setFeedback("trip-feedback", "");
    renderTrips();
  }

  $("operating-date")?.addEventListener("change", loadVehicleDutyAndTrips);

  $("start-trip")?.addEventListener("click", async () => {
    const trip = state.selectedTrip, vehicle = state.selectedVehicle;
    if (!trip || !vehicle) return;
    $("start-trip").disabled = true;
    $("start-trip").querySelector("span").textContent = "FAHRT WIRD GESTARTET …";
    try {
      const { data, error } = await window.avgSupabase.from("avg_trips")
        .update({ status: "running" }).eq("id", trip.id).eq("operator_id", state.operatorId)
        .eq("status", "planned").select("id").single();
      if (error) throw error;
      if (!data) throw new Error("Die Fahrt wurde zwischenzeitlich geändert.");
      const vehicleUpdate = await window.avgSupabase.from("avg_vehicles")
        .update({ status: "in_service" }).eq("id", vehicle.id).eq("operator_id", state.operatorId);
      if (vehicleUpdate.error) console.warn("Fahrzeugstatus konnte nicht aktualisiert werden:", vehicleUpdate.error);
      trip.status = "running";
      state.activeTrip = trip;
      showActiveTrip(trip);
    } catch (error) {
      console.error("AVG Drive start trip:", error);
      setFeedback("trip-feedback", "Fahrt konnte nicht gestartet werden: " + error.message);
      $("start-trip").disabled = false;
    } finally {
      $("start-trip").querySelector("span").textContent = "GEWÄHLTE FAHRT STARTEN";
    }
  });

  function showActiveTrip(trip) {
    const line = state.lines.get(trip.line_id) || {};
    const endpoints = tripEndpoints(trip);
    $("trip-selection-panel").hidden = true;
    $("active-trip-panel").hidden = false;
    $("active-trip-content").innerHTML = '<div class="active-line-number">' + escapeHtml(line.line_number || "—") +
      '</div><div class="active-route"><span>LINIE ' + escapeHtml(line.line_number || "—") + ' · ' +
      escapeHtml(trip.trip_number || "") + '</span><h2>' + escapeHtml(directionName(line, trip.direction)) +
      '</h2><p>' + escapeHtml(endpoints.first) + ' → ' + escapeHtml(endpoints.last) + '</p>' +
      '<div class="active-times"><div><small>ABFAHRT</small><strong>' + escapeHtml(formatTime(trip.scheduled_departure_time)) +
      '</strong></div><div><small>ANKUNFT</small><strong>' + escapeHtml(formatTime(trip.scheduled_arrival_time)) +
      '</strong></div></div></div>';
  }

  function directionName(line, direction) {
    return (direction === 2 ? line.direction_2_name : line.direction_1_name) || "Fahrtrichtung";
  }

  $("finish-trip")?.addEventListener("click", async () => {
    const trip = state.activeTrip, vehicle = state.selectedVehicle;
    if (!trip || !vehicle) return;
    $("finish-trip").disabled = true;
    $("finish-trip").textContent = "FAHRT WIRD BEENDET …";
    try {
      const { data, error } = await window.avgSupabase.from("avg_trips")
        .update({ status: "completed" }).eq("id", trip.id).eq("operator_id", state.operatorId)
        .eq("status", "running").select("id").single();
      if (error) throw error;
      if (!data) throw new Error("Die Fahrt konnte nicht als laufend gefunden werden.");
      const { data: otherRunning, error: runningError } = await window.avgSupabase.from("avg_trips")
        .select("id").eq("operator_id", state.operatorId).eq("vehicle_id", vehicle.id).eq("status", "running");
      if (runningError) throw runningError;
      if (!otherRunning?.length) {
        const { error: vehicleError } = await window.avgSupabase.from("avg_vehicles")
          .update({ status: "available" }).eq("id", vehicle.id).eq("operator_id", state.operatorId).eq("status", "in_service");
        if (vehicleError) console.warn("Fahrzeugstatus konnte nicht zurückgesetzt werden:", vehicleError);
      }
      state.activeTrip = null;
      $("active-trip-panel").hidden = true;
      $("trip-selection-panel").hidden = false;
      await loadVehicleDutyAndTrips();
    } catch (error) {
      console.error("AVG Drive finish trip:", error);
      $("finish-trip").disabled = false;
      $("finish-trip").textContent = "FAHRT BEENDEN";
      setFeedback("trip-feedback", "Fahrt konnte nicht beendet werden: " + error.message);
    }
  });

  $("change-vehicle")?.addEventListener("click", () => {
    if (state.activeTrip) {
      setFeedback("trip-feedback", "Bitte beenden Sie zuerst die aktive Fahrt.");
      return;
    }
    $("driver-workspace").hidden = true;
    $("login-layout").hidden = false;
    $("vehicle-selection").hidden = false;
    $("login-title").textContent = "Fahrzeug wechseln";
    $("login-subtitle").textContent = "Wählen Sie ein anderes einsatzbereites Fahrzeug.";
    state.selectedVehicle = null;
    state.selectedTrip = null;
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