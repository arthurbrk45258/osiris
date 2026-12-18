const tables = [
  { id: "T01", name: "Ultra 1", x: 31, y: 27, zone: "ULTRA" },
  { id: "T02", name: "Ultra 2", x: 24, y: 38, zone: "ULTRA" },
  { id: "T03", name: "Ultra 3", x: 38, y: 38, zone: "ULTRA" },
  { id: "T04", name: "Ultra 4", x: 31, y: 49, zone: "ULTRA" },
  { id: "T05", name: "Royal 1", x: 72, y: 64, zone: "ROYAL" },
  { id: "T06", name: "Royal 2", x: 72, y: 75, zone: "ROYAL" },
  { id: "T07", name: "Royal 3", x: 72, y: 86, zone: "ROYAL" },
  { id: "T08", name: "Mini Royal", x: 50, y: 28, zone: "MINI ROYAL" },
  { id: "T09", name: "Piste 1", x: 57, y: 34, zone: "PISTE" },
  { id: "T10", name: "Piste 2", x: 57, y: 46, zone: "PISTE" },
  { id: "T11", name: "Piste 3", x: 57, y: 58, zone: "PISTE" },
  { id: "T12", name: "Piste 4", x: 43, y: 78, zone: "PISTE" }
];

const $ = (selector) => document.querySelector(selector);
const floorplan = $("#floorplan");
const dateStrip = $("#date-strip");
const bookingForm = $("#booking-form");
const guestCount = $("#guest-count");
const selectedDateInput = $("#service-date");
const monthLabel = $("#month-label");
const availabilityStatus = $("#availability-status");
const tableCount = $("#table-count");
const apiEndpoint = bookingForm.dataset.endpoint.trim();
const availability = new Map();
let selectedTable = null;
let selectedDate = null;
let availabilityRequest;
let refreshTimer;

function nextFriday(fromDate = new Date()) {
  const date = new Date(fromDate);
  date.setHours(12, 0, 0, 0);
  const daysUntilFriday = (5 - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + daysUntilFriday);
  return date;
}

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(date, options) {
  return new Intl.DateTimeFormat("fr-FR", options).format(date);
}

function clearMessages() {
  $("#form-error").hidden = true;
  $("#form-error").textContent = "";
  $("#form-success").hidden = true;
  $("#form-success").textContent = "";
}

function setAvailabilityMessage(message, state = "") {
  availabilityStatus.textContent = message;
  availabilityStatus.className = `availability-status${state ? ` ${state}` : ""}`;
  $("#room-status").classList.toggle("offline", state === "error");
}

function renderDates() {
  const firstFriday = nextFriday();
  const dates = [];
  for (let week = 0; week < 3; week += 1) {
    const friday = new Date(firstFriday);
    friday.setDate(friday.getDate() + week * 7);
    const saturday = new Date(friday);
    saturday.setDate(saturday.getDate() + 1);
    dates.push(friday, saturday);
  }
  monthLabel.textContent = formatDate(dates[0], { month: "long", year: "numeric" }).toUpperCase();
  dateStrip.replaceChildren();
  dates.forEach((date, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "date-option";
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = `<span>${index % 2 === 0 ? "VEN" : "SAM"}</span><span>${formatDate(date, { day: "2-digit" })}</span>`;
    button.addEventListener("click", () => selectDate(date, button));
    dateStrip.append(button);
    if (index === 0) selectDate(date, button);
  });
}

function selectDate(date, selectedButton) {
  selectedDate = new Date(date);
  selectedDateInput.value = localDateValue(selectedDate);
  $("#chosen-date").textContent = formatDate(selectedDate, { weekday: "long", day: "numeric", month: "long" });
  dateStrip.querySelectorAll(".date-option").forEach((button) => {
    const active = button === selectedButton;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  selectedTable = null;
  availability.clear();
  bookingForm.hidden = true;
  $("#selection-placeholder").hidden = false;
  renderTables();
  clearMessages();
  loadAvailability();
}

function normalizeTableAvailability(item) {
  if (!item || typeof item !== "object") return null;
  const table = tables.find((candidate) => candidate.id === item.id);
  const capacity = Number(item.capacity);
  const occupiedSeats = Number(item.occupiedSeats);
  const remainingSeats = Number(item.remainingSeats);
  if (
    !table ||
    !Number.isInteger(capacity) || capacity < 1 ||
    !Number.isInteger(occupiedSeats) || occupiedSeats < 0 ||
    !Number.isInteger(remainingSeats) || remainingSeats < 0 ||
    occupiedSeats + remainingSeats !== capacity ||
    !Array.isArray(item.instagramHandles) ||
    item.instagramHandles.length > occupiedSeats ||
    item.instagramHandles.some((handle) => typeof handle !== "string" || !/^@?[A-Za-z0-9._]{1,30}$/.test(handle))
  ) {
    return null;
  }
  return {
    ...table,
    capacity,
    occupiedSeats,
    remainingSeats,
    instagramHandles: item.instagramHandles
  };
}

function renderTables() {
  const fragment = document.createDocumentFragment();
  tables.forEach((table) => {
    const data = availability.get(table.id);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-marker";
    button.style.left = `${table.x}%`;
    button.style.top = `${table.y}%`;
    button.dataset.tableId = table.id;
    button.disabled = !data;
    button.setAttribute("aria-pressed", String(selectedTable?.id === table.id));
    if (data) {
      button.classList.toggle("full", data.remainingSeats === 0);
      button.classList.toggle("selected", selectedTable?.id === table.id);
      button.setAttribute(
        "aria-label",
        `${table.name}, ${data.remainingSeats} place${data.remainingSeats > 1 ? "s" : ""} disponible${data.remainingSeats > 1 ? "s" : ""}. Sélectionner`
      );
      button.title = `${table.name} · ${data.remainingSeats}/${data.capacity} places disponibles`;
      button.innerHTML = `${table.id}<small>${data.remainingSeats}/${data.capacity} places</small>`;
    } else {
      button.setAttribute("aria-label", `${table.name}, disponibilité inconnue`);
      button.innerHTML = `${table.id}<small>—</small>`;
    }
    button.addEventListener("click", () => {
      const current = availability.get(table.id);
      if (current) selectTable(current);
    });
    fragment.append(button);
  });
  floorplan.querySelectorAll(".table-marker").forEach((button) => button.remove());
  floorplan.append(fragment);
}

function renderOccupants(table) {
  const container = $("#table-occupants");
  container.replaceChildren();
  const heading = document.createElement("strong");
  heading.className = "occupants-heading";
  heading.textContent = `${table.occupiedSeats} place${table.occupiedSeats > 1 ? "s" : ""} déjà prise${table.occupiedSeats > 1 ? "s" : ""} · ${table.remainingSeats} restante${table.remainingSeats > 1 ? "s" : ""}`;
  container.append(heading);

  if (table.instagramHandles.length === 0) {
    const empty = document.createElement("p");
    empty.className = "occupants-empty";
    empty.textContent = "Aucun profil Instagram partagé pour le moment.";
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

function selectTable(table) {
  selectedTable = table;
  floorplan.querySelectorAll(".table-marker").forEach((button) => {
    const active = button.dataset.tableId === table.id;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#chosen-table-name").textContent = `${table.name} · ${table.zone}`;
  $("#table-id").value = table.id;
  $("#table-name").value = table.name;
  $("#selection-placeholder").hidden = true;
  bookingForm.hidden = false;
  renderOccupants(table);
  renderGuestOptions(table.remainingSeats);
  $("#submit-button").disabled = table.remainingSeats === 0;
  clearMessages();
  if (table.remainingSeats === 0) {
    $("#form-error").textContent = "Cette table est complète. Consultez ses profils Instagram ou choisissez une autre table.";
    $("#form-error").hidden = false;
  }
  if (window.matchMedia("(max-width: 680px)").matches) {
    bookingForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderGuestOptions(remainingSeats, preserveSelection = false) {
  const previousCount = preserveSelection ? Number(guestCount.value) : 0;
  guestCount.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.disabled = true;
  placeholder.selected = true;
  placeholder.textContent = "Combien serez-vous ?";
  guestCount.append(placeholder);

  for (let count = 1; count <= Math.min(remainingSeats, 12); count += 1) {
    const option = document.createElement("option");
    option.value = String(count);
    option.textContent = `${count} personne${count > 1 ? "s" : ""}`;
    guestCount.append(option);
  }
  if (previousCount > 0 && previousCount <= remainingSeats) {
    guestCount.value = String(previousCount);
  } else if (previousCount > remainingSeats) {
    $("#form-error").textContent = "Le nombre de personnes choisi dépasse les places restantes. Ajustez-le pour continuer.";
    $("#form-error").hidden = false;
  }
  guestCount.disabled = remainingSeats === 0;
}

async function loadAvailability() {
  if (availabilityRequest) availabilityRequest.abort();
  if (!apiEndpoint) {
    availability.clear();
    selectedTable = null;
    bookingForm.hidden = true;
    $("#selection-placeholder").hidden = false;
    renderTables();
    setAvailabilityMessage("La connexion à la base de données sera activée dès que sa configuration nous sera transmise.", "error");
    return;
  }

  const requestedDate = selectedDateInput.value;
  const controller = new AbortController();
  availabilityRequest = controller;
  setAvailabilityMessage("Actualisation des disponibilités…");
  try {
    const url = new URL(apiEndpoint, window.location.href);
    url.searchParams.set("date", requestedDate);
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      signal: controller.signal
    });
    if (!response.ok) throw new Error("Les disponibilités ne sont pas accessibles pour le moment.");
    const payload = await response.json();
    if (requestedDate !== selectedDateInput.value) return;
    if (!payload || !Array.isArray(payload.tables)) {
      throw new Error("La réponse du service de réservation est invalide.");
    }

    const updatedAvailability = new Map();
    payload.tables.forEach((item) => {
      const normalized = normalizeTableAvailability(item);
      if (normalized) updatedAvailability.set(normalized.id, normalized);
    });
    if (updatedAvailability.size !== tables.length) {
      throw new Error("Les disponibilités reçues sont incomplètes. Réessayez plus tard.");
    }
    availability.clear();
    updatedAvailability.forEach((value, key) => availability.set(key, value));
    if (selectedTable) {
      selectedTable = availability.get(selectedTable.id) || null;
      if (selectedTable) {
        renderOccupants(selectedTable);
        $("#form-error").hidden = true;
        $("#form-error").textContent = "";
        renderGuestOptions(selectedTable.remainingSeats, true);
        $("#submit-button").disabled = selectedTable.remainingSeats === 0;
        if (selectedTable.remainingSeats === 0) {
          $("#form-error").textContent = "Cette table est maintenant complète. Choisissez une autre table.";
          $("#form-error").hidden = false;
        }
      } else {
        bookingForm.hidden = true;
        $("#selection-placeholder").hidden = false;
      }
    }
    renderTables();
    const openTables = [...availability.values()].filter((table) => table.remainingSeats > 0).length;
    tableCount.textContent = `${openTables} table${openTables > 1 ? "s" : ""} avec des places`;
    setAvailabilityMessage("Disponibilités actualisées à l’instant.", "online");
  } catch (error) {
    if (error.name === "AbortError") return;
    availability.clear();
    selectedTable = null;
    bookingForm.hidden = true;
    $("#selection-placeholder").hidden = false;
    renderTables();
    tableCount.textContent = "—";
    setAvailabilityMessage(error.message || "Impossible de charger les disponibilités. Réessayez.", "error");
  } finally {
    if (availabilityRequest === controller) availabilityRequest = null;
  }
}

$("#change-table").addEventListener("click", () => {
  floorplan.scrollIntoView({ behavior: "smooth", block: "center" });
  floorplan.querySelector(`[data-table-id="${selectedTable?.id}"]`)?.focus();
});

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessages();
  if (!bookingForm.reportValidity()) return;

  if (!apiEndpoint || !selectedTable || !selectedDate) {
    $("#form-error").textContent = "La réservation n’a pas pu être envoyée. Vérifiez la disponibilité de la table.";
    $("#form-error").hidden = false;
    return;
  }

  const submitButton = $("#submit-button");
  submitButton.disabled = true;
  submitButton.textContent = "Envoi de votre demande…";
  let submitted = false;
  try {
    const response = await fetch(apiEndpoint, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", "Cache-Control": "no-cache" },
      body: JSON.stringify({
        ...Object.fromEntries(new FormData(bookingForm)),
        guests: Number(guestCount.value),
        instagram: $("#guest-instagram").value.trim().replace(/^@/, "")
      })
    });
    if (!response.ok) {
      throw new Error(response.status === 409
        ? "Cette table vient d’être complète. Choisissez une autre table ou une autre date."
        : "La demande n’a pas pu être enregistrée. Réessayez dans quelques instants.");
    }
    submitted = true;
    $("#form-success").textContent = "Votre demande a bien été enregistrée. Notre équipe vous contactera pour la confirmer.";
    $("#form-success").hidden = false;
    await loadAvailability();
  } catch (error) {
    $("#form-error").textContent = error instanceof TypeError
      ? "Le service est momentanément indisponible. Réessayez plus tard."
      : error.message || "Le service est momentanément indisponible. Réessayez plus tard.";
    $("#form-error").hidden = false;
    if (error.message.includes("complète")) await loadAvailability();
  } finally {
    submitButton.disabled = submitted || !selectedTable;
    submitButton.innerHTML = submitted
      ? "Demande envoyée <span aria-hidden=\"true\">✓</span>"
      : 'Rejoindre cette table <span aria-hidden="true">↗</span>';
  }
});

$("#menu-toggle").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const expanded = button.getAttribute("aria-expanded") === "true";
  button.setAttribute("aria-expanded", String(!expanded));
  button.setAttribute("aria-label", expanded ? "Ouvrir le menu" : "Fermer le menu");
  $(".site-nav").classList.toggle("open", !expanded);
});

$(".site-nav").addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    $(".site-nav").classList.remove("open");
    $("#menu-toggle").setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearInterval(refreshTimer);
    availabilityRequest?.abort();
  } else {
    loadAvailability();
    refreshTimer = setInterval(loadAvailability, 15000);
  }
});

$("#current-year").textContent = String(new Date().getFullYear());
renderDates();
renderTables();
refreshTimer = setInterval(loadAvailability, 15000);
