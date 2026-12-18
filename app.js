import { supabaseConfig } from "./supabase-config.js";

const $ = (selector) => document.querySelector(selector);
const floorplan = $("#floorplan");
const dateStrip = $("#date-strip");
const bookingForm = $("#booking-form");
const guestCount = $("#guest-count");
const availability = new Map();
const categoryColors = {
  Ultra: "#d62828",
  Royal: "#741bb9",
  "Mini Royal": "#e5dc00",
  "Piste / Estrade": "#315ad1",
  VIP: "#171717",
  Rotonde: "#78bd45",
  Carré: "#ef9346"
};
let selectedDate;
let selectedTable;
let selectedDateButton;
let dateButtons = [];
let availabilityRequest;
let refreshTimer;
let submitted = false;

function localDateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(date, options) {
  return new Intl.DateTimeFormat("fr-FR", options).format(date);
}

function nextServiceDate(from = new Date()) {
  const date = new Date(from);
  date.setHours(12, 0, 0, 0);
  const daysUntilFriday = (5 - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + daysUntilFriday);
  return date;
}

function setConnectionStatus(online, text) {
  const status = $("#connection-status");
  status.classList.toggle("offline", !online);
  status.innerHTML = `<i></i> ${text}`;
}

function setError(message) {
  const box = $("#app-error");
  box.textContent = message;
  box.hidden = !message;
}

function clearFormMessages() {
  $("#form-error").textContent = "";
  $("#form-error").hidden = true;
  $("#save-status").textContent = "";
  $("#save-status").hidden = true;
}

function renderDates() {
  const firstServiceDate = nextServiceDate();
  const dates = [];
  for (let week = 0; week < 5; week += 1) {
    const friday = new Date(firstServiceDate);
    friday.setDate(friday.getDate() + week * 7);
    const saturday = new Date(friday);
    saturday.setDate(saturday.getDate() + 1);
    dates.push(friday, saturday);
  }

  dateStrip.replaceChildren();
  dateButtons = dates.map((date) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "date-option";
    button.setAttribute("aria-pressed", "false");
    const day = document.createElement("span");
    day.textContent = formatDate(date, { weekday: "short" }).replace(".", "");
    const number = document.createElement("span");
    number.textContent = formatDate(date, { day: "2-digit" });
    button.append(day, number);
    button.addEventListener("click", () => selectDate(date, button));
    dateStrip.append(button);
    return button;
  });
  selectDate(dates[0], dateButtons[0]);
}

function selectDate(date, button) {
  selectedDate = new Date(date);
  selectedDateButton = button;
  $("#service-date").value = localDateValue(selectedDate);
  $("#service-heading").textContent = formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long" }).toUpperCase();
  $("#service-summary").textContent = formatDate(selectedDate, { weekday: "short", day: "numeric", month: "short" });
  dateButtons.forEach((dateButton) => {
    const active = dateButton === selectedDateButton;
    dateButton.classList.toggle("active", active);
    dateButton.setAttribute("aria-pressed", String(active));
  });
  availability.clear();
  selectedTable = null;
  submitted = false;
  $("#booking-panel").classList.remove("panel-open");
  bookingForm.hidden = true;
  $("#panel-empty").hidden = false;
  clearFormMessages();
  renderTables();
  void loadAvailability();
}

function normalizeTable(item) {
  if (!item || typeof item !== "object") return null;
  const id = String(item.table_id || "");
  const unlimitedCapacity = item.unlimited_capacity === true;
  const capacity = Number(item.capacity);
  const occupiedSeats = Number(item.occupied_seats);
  const remainingSeats = item.remaining_seats === null ? null : Number(item.remaining_seats);
  const mapX = Number(item.map_x);
  const mapY = Number(item.map_y);
  const instagramHandles = item.instagram_handles;
  const priceMin = Number(item.price_min);
  const priceMax = Number(item.price_max);
  if (
    !/^T\d{2}$/.test(id) ||
    (unlimitedCapacity ? item.capacity !== null || item.remaining_seats !== null : !Number.isInteger(capacity) || capacity < 1) ||
    !Number.isInteger(occupiedSeats) || occupiedSeats < 0 ||
    (!unlimitedCapacity && (!Number.isInteger(remainingSeats) || remainingSeats !== Math.max(capacity - occupiedSeats, 0))) ||
    (unlimitedCapacity && remainingSeats !== null) ||
    !Number.isFinite(mapX) || mapX < 0 || mapX > 100 ||
    !Number.isFinite(mapY) || mapY < 0 || mapY > 100 ||
    !Number.isFinite(priceMin) || priceMin < 0 ||
    !Number.isFinite(priceMax) || priceMax < priceMin ||
    !Array.isArray(instagramHandles) ||
    instagramHandles.some((handle) => typeof handle !== "string" || !/^@?[A-Za-z0-9._]{1,30}$/.test(handle))
  ) return null;
  return {
    id,
    name: String(item.display_name || id),
    category: String(item.category || "Table"),
    capacity: unlimitedCapacity ? null : capacity,
    unlimitedCapacity,
    occupiedSeats,
    remainingSeats,
    mapX,
    mapY,
    priceMin,
    priceMax,
    instagramHandles
  };
}

function renderTables() {
  floorplan.querySelectorAll(".table-marker").forEach((marker) => marker.remove());
  const fragment = document.createDocumentFragment();
  const categoryNames = new Set();
  const sortedTables = [...availability.values()].sort((a, b) => a.id.localeCompare(b.id));

  sortedTables.forEach((table) => {
    categoryNames.add(table.category);
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "table-marker";
    marker.style.left = `${table.mapX}%`;
    marker.style.top = `${table.mapY}%`;
    marker.style.setProperty("--zone", categoryColors[table.category] || "#68756a");
    marker.dataset.tableId = table.id;
    marker.disabled = !table.unlimitedCapacity && table.remainingSeats === 0;
    marker.classList.toggle("full", !table.unlimitedCapacity && table.remainingSeats === 0);
    marker.classList.toggle("selected", selectedTable?.id === table.id);
    marker.setAttribute("aria-pressed", String(selectedTable?.id === table.id));
    marker.setAttribute(
      "aria-label",
      table.unlimitedCapacity
        ? `${table.name}, capacité sans limite prédéfinie`
        : `${table.name}, ${table.remainingSeats} place${table.remainingSeats > 1 ? "s" : ""} disponible${table.remainingSeats > 1 ? "s" : ""}`
    );
    marker.title = `${table.name} · ${table.unlimitedCapacity ? "capacité libre" : `${table.remainingSeats}/${table.capacity} places`} · ${priceText(table)}`;
    marker.innerHTML = `${table.id}<small>${table.unlimitedCapacity ? "∞" : table.remainingSeats}</small>`;
    marker.addEventListener("click", () => selectTable(table));
    fragment.append(marker);
  });
  floorplan.append(fragment);
  renderCategoryLegend([...categoryNames]);
}

function priceText(table) {
  return table.priceMin === table.priceMax
    ? `${table.priceMin} €`
    : `${table.priceMin}–${table.priceMax} €`;
}

function renderCategoryLegend(categories) {
  const legend = $("#zone-legend");
  legend.replaceChildren();
  categories.forEach((category) => {
    const item = document.createElement("span");
    const dot = document.createElement("i");
    dot.style.backgroundColor = categoryColors[category] || "#68756a";
    item.append(dot, document.createTextNode(category));
    legend.append(item);
  });
}

function renderOccupants(table) {
  const container = $("#table-occupants");
  container.replaceChildren();
  const heading = document.createElement("strong");
  heading.className = "occupants-heading";
  heading.textContent = table.unlimitedCapacity
    ? `${table.occupiedSeats} place${table.occupiedSeats === 1 ? "" : "s"} déjà réservée${table.occupiedSeats === 1 ? "" : "s"} · capacité sans limite prédéfinie`
    : `${table.occupiedSeats} place${table.occupiedSeats === 1 ? "" : "s"} prise${table.occupiedSeats === 1 ? "" : "s"} · ${table.remainingSeats} restante${table.remainingSeats === 1 ? "" : "s"}`;
  container.append(heading);

  if (table.instagramHandles.length === 0) {
    const empty = document.createElement("p");
    empty.className = "occupants-empty";
    empty.textContent = "Soyez le premier à rejoindre cette table.";
    container.append(empty);
    return;
  }

  const list = document.createElement("ul");
  table.instagramHandles.forEach((handle) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    const username = handle.replace(/^@/, "");
    link.href = `https://www.instagram.com/${encodeURIComponent(username)}/`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = `@${username}`;
    link.setAttribute("aria-label", `Profil Instagram @${username}, ouvre un nouvel onglet`);
    item.append(link);
    list.append(item);
  });
  container.append(list);
}

function configureGuestCount(table, keepCurrent = false) {
  const previous = keepCurrent ? guestCount.value : "1";
  guestCount.min = "1";
  if (table.unlimitedCapacity) {
    guestCount.removeAttribute("max");
  } else {
    guestCount.max = String(table.remainingSeats);
  }
  guestCount.disabled = !table.unlimitedCapacity && table.remainingSeats < 1;
  guestCount.value = previous && (table.unlimitedCapacity || Number(previous) <= table.remainingSeats)
    ? previous
    : "1";
}

function selectTable(table) {
  selectedTable = table;
  submitted = false;
  $("#selected-table-number").textContent = table.id;
  $("#selected-table-name").textContent = table.name;
  $("#selected-table-capacity").textContent = table.unlimitedCapacity
    ? "Capacité sans limite prédéfinie"
    : `${table.remainingSeats} place${table.remainingSeats === 1 ? "" : "s"} disponible${table.remainingSeats === 1 ? "" : "s"} sur ${table.capacity}`;
  $("#selected-table-price").textContent = `${table.category} · ${priceText(table)}`;
  $("#table-id").value = table.id;
  const tableIsFull = !table.unlimitedCapacity && table.remainingSeats === 0;
  $("#availability-pill").textContent = tableIsFull ? "Complet" : "Disponible";
  $("#availability-pill").classList.toggle("full", tableIsFull);
  renderOccupants(table);
  configureGuestCount(table);
  $("#panel-empty").hidden = true;
  bookingForm.hidden = false;
  $("#save-booking").disabled = tableIsFull;
  clearFormMessages();
  renderTables();
  if (window.matchMedia("(max-width: 820px)").matches) {
    $("#booking-panel").classList.add("panel-open");
  }
  if (table.remainingSeats === 0) {
    $("#form-error").textContent = "Cette table est complète. Choisissez une autre table pour continuer.";
    $("#form-error").hidden = false;
  }
}

async function supabaseRequest(path, body, signal) {
  const response = await fetch(`${supabaseConfig.restUrl}${path}`, {
    method: "POST",
    cache: "no-store",
    headers: {
      apikey: supabaseConfig.publishableKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Cache-Control": "no-cache"
    },
    body: JSON.stringify(body),
    signal
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message || payload?.details || "Le service de réservation est indisponible.");
    error.code = payload?.code;
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function loadAvailability() {
  availabilityRequest?.abort();
  const controller = new AbortController();
  availabilityRequest = controller;
  $("#plan-loading").hidden = false;
  setConnectionStatus(true, "Actualisation…");

  try {
    const rows = await supabaseRequest("rpc/get_customer_table_availability", {
      p_service_date: $("#service-date").value
    }, controller.signal);
    if (!Array.isArray(rows)) throw new Error("La réponse des disponibilités est invalide.");

    const updated = new Map();
    rows.forEach((row) => {
      const table = normalizeTable(row);
      if (!table || updated.has(table.id)) throw new Error("Les données des tables reçues sont incomplètes.");
      updated.set(table.id, table);
    });

    availability.clear();
    updated.forEach((table, id) => availability.set(id, table));
    if (selectedTable) {
      selectedTable = availability.get(selectedTable.id) || null;
      if (selectedTable) {
        renderOccupants(selectedTable);
        $("#selected-table-capacity").textContent = selectedTable.unlimitedCapacity
          ? "Capacité sans limite prédéfinie"
          : `${selectedTable.remainingSeats} place${selectedTable.remainingSeats === 1 ? "" : "s"} disponible${selectedTable.remainingSeats === 1 ? "" : "s"} sur ${selectedTable.capacity}`;
        const tableIsFull = !selectedTable.unlimitedCapacity && selectedTable.remainingSeats === 0;
        $("#availability-pill").textContent = tableIsFull ? "Complet" : "Disponible";
        $("#availability-pill").classList.toggle("full", tableIsFull);
        configureGuestCount(selectedTable, true);
        $("#save-booking").disabled = submitted || tableIsFull;
      } else {
        bookingForm.hidden = true;
        $("#panel-empty").hidden = false;
      }
    }

    renderTables();
    const openTables = [...availability.values()].filter(
      (table) => table.unlimitedCapacity || table.remainingSeats > 0
    );
    const availableSeats = openTables.some((table) => table.unlimitedCapacity)
      ? "Illimité"
      : String(openTables.reduce((sum, table) => sum + table.remainingSeats, 0));
    $("#available-tables").textContent = String(openTables.length);
    $("#available-seats").textContent = availableSeats;
    $("#available-count").textContent = String(openTables.length);
    $("#availability-caption").textContent = formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long" });
    $("#plan-loading").hidden = true;
    setError(rows.length ? "" : "Aucune table n’est encore configurée dans l’inventaire. Ajoutez vos tables au moyen du script SQL.");
    setConnectionStatus(true, "Service actif");
  } catch (error) {
    if (error.name === "AbortError") return;
    availability.clear();
    selectedTable = null;
    bookingForm.hidden = true;
    $("#panel-empty").hidden = false;
    renderTables();
    $("#available-tables").textContent = "—";
    $("#available-seats").textContent = "—";
    $("#available-count").textContent = "—";
    $("#plan-loading").hidden = true;
    setError(error.message || "Impossible de charger les disponibilités. Réessayez.");
    setConnectionStatus(false, "Base de données indisponible");
  } finally {
    if (availabilityRequest === controller) availabilityRequest = null;
  }
}

function showBookingError(message) {
  $("#form-error").textContent = message;
  $("#form-error").hidden = false;
  $("#save-status").hidden = true;
}

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearFormMessages();
  if (!bookingForm.reportValidity()) return;
  if (!selectedTable || !selectedDate || submitted) {
    showBookingError("Sélectionnez une table disponible avant de confirmer.");
    return;
  }

  const submitButton = $("#save-booking");
  submitButton.disabled = true;
  submitButton.textContent = "Enregistrement…";
  try {
    await supabaseRequest("rpc/create_customer_reservation", {
      p_service_date: localDateValue(selectedDate),
      p_table_id: selectedTable.id,
      p_guests: Number(guestCount.value),
      p_full_name: $("#guest-name").value.trim(),
      p_instagram_handle: $("#guest-instagram").value.trim().replace(/^@/, ""),
      p_email: $("#guest-email").value.trim(),
      p_phone: $("#guest-phone").value.trim(),
      p_message: $("#guest-message").value.trim() || null
    });
    submitted = true;
    $("#save-status").textContent = "Votre réservation est enregistrée. Notre équipe vous contactera pour la confirmer.";
    $("#save-status").hidden = false;
    $("#guest-name").value = "";
    $("#guest-instagram").value = "";
    $("#guest-email").value = "";
    $("#guest-phone").value = "";
    $("#guest-message").value = "";
    await loadAvailability();
  } catch (error) {
    const message = error.message.toLowerCase().includes("table_full")
      ? "Cette table vient d’être complète. Choisissez une autre table ou réduisez le nombre de personnes."
      : error.message || "La réservation n’a pas pu être enregistrée. Réessayez.";
    showBookingError(message);
    if (error.message.toLowerCase().includes("table_full")) await loadAvailability();
  } finally {
    submitButton.disabled = submitted || !selectedTable || (!selectedTable.unlimitedCapacity && selectedTable.remainingSeats === 0);
    submitButton.innerHTML = submitted
      ? "Réservation enregistrée <span>✓</span>"
      : 'Confirmer la réservation <span>→</span>';
  }
});

$("#date-prev").addEventListener("click", () => {
  const index = dateButtons.indexOf(selectedDateButton);
  if (index > 0) dateButtons[index - 1].click();
});

$("#date-next").addEventListener("click", () => {
  const index = dateButtons.indexOf(selectedDateButton);
  if (index < dateButtons.length - 1) dateButtons[index + 1].click();
});

$("#today-button").addEventListener("click", () => dateButtons[0]?.click());
$("#close-panel").addEventListener("click", () => $("#booking-panel").classList.remove("panel-open"));

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearInterval(refreshTimer);
    availabilityRequest?.abort();
  } else {
    void loadAvailability();
    refreshTimer = setInterval(() => void loadAvailability(), 15000);
  }
});

$("#current-year")?.replaceChildren(document.createTextNode(String(new Date().getFullYear())));
renderDates();
renderTables();
refreshTimer = setInterval(() => void loadAvailability(), 15000);
