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
const selectedDateInput = $("#service-date");
const monthLabel = $("#month-label");
let selectedTable = null;
let selectedDate = null;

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
  clearMessages();
}

function renderTables() {
  const fragment = document.createDocumentFragment();
  tables.forEach((table) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-marker";
    button.style.left = `${table.x}%`;
    button.style.top = `${table.y}%`;
    button.dataset.tableId = table.id;
    button.setAttribute("aria-label", `${table.name}, ${table.zone}. Sélectionner`);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = `${table.id}<small>${table.zone}</small>`;
    button.addEventListener("click", () => selectTable(table));
    fragment.append(button);
  });
  floorplan.append(fragment);
}

function selectTable(table) {
  selectedTable = table;
  floorplan.querySelectorAll(".table-marker").forEach((button) => {
    const active = button.dataset.tableId === table.id;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#chosen-table-name").textContent = table.name;
  $("#table-id").value = table.id;
  $("#table-name").value = table.name;
  $("#selection-placeholder").hidden = true;
  bookingForm.hidden = false;
  clearMessages();
  if (window.matchMedia("(max-width: 680px)").matches) {
    bookingForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function clearMessages() {
  $("#form-error").hidden = true;
  $("#form-error").textContent = "";
  $("#form-success").hidden = true;
  $("#form-success").textContent = "";
}

$("#change-table").addEventListener("click", () => {
  floorplan.scrollIntoView({ behavior: "smooth", block: "center" });
  floorplan.querySelector(`[data-table-id="${selectedTable?.id}"]`)?.focus();
});

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearMessages();

  if (!bookingForm.reportValidity()) return;

  const endpoint = bookingForm.dataset.endpoint.trim();
  if (!endpoint) {
    $("#form-error").textContent = "Les demandes en ligne ne sont pas encore activées. Votre demande n’a pas été envoyée.";
    $("#form-error").hidden = false;
    return;
  }

  const submitButton = $("#submit-button");
  submitButton.disabled = true;
  submitButton.textContent = "Envoi de votre demande…";
  let submitted = false;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(bookingForm)))
    });
    if (!response.ok) {
      throw new Error(response.status === 409
        ? "Cette table n’est plus disponible à cette date. Choisissez une autre table."
        : "La demande n’a pas pu être enregistrée. Réessayez dans quelques instants.");
    }
    submitted = true;
    $("#form-success").textContent = "Votre demande a bien été transmise. Notre équipe vous contactera pour la confirmer.";
    $("#form-success").hidden = false;
  } catch (error) {
    $("#form-error").textContent = error instanceof TypeError
      ? "Le service est momentanément indisponible. Réessayez plus tard."
      : error.message || "Le service est momentanément indisponible. Réessayez plus tard.";
    $("#form-error").hidden = false;
  } finally {
    submitButton.disabled = submitted;
    submitButton.innerHTML = submitted
      ? "Demande envoyée <span aria-hidden=\"true\">✓</span>"
      : 'Envoyer ma demande <span aria-hidden="true">↗</span>';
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

$("#current-year").textContent = String(new Date().getFullYear());
$("#table-count").textContent = `${tables.length} tables`;
renderTables();
renderDates();
