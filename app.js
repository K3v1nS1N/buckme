"use strict";

const DEFAULT_OWNER = "K3v1nS1N";
const DEFAULT_REPO = "buckme-data";
const DATA_PATH = "debts.json";
const KEYS = {
  debts: "buckme.debts.v1",
  token: "buckme.github.token",
  owner: "buckme.github.owner",
  repo: "buckme.github.repo",
  sha: "buckme.github.sha",
  pending: "buckme.pendingSync",
  theme: "buckme.theme",
  showAmounts: "buckme.showAmounts",
  welcome: "buckme.welcome"
};

const PRIORITIES = {
  green: { label: "Verde", detail: "può aspettare", rank: 2 },
  yellow: { label: "Giallo", detail: "media importanza", rank: 1 },
  red: { label: "Rosso", detail: "da saldare subito", rank: 0 }
};

function normalizePriority(value) {
  return value === "yellow" || value === "red" ? value : "green";
}

const state = {
  debts: loadDebts(),
  filter: "open",
  priorityFilter: null,
  revealed: new Set(),
  editingId: null,
  syncing: false,
  syncTimer: null,
  deferredInstall: null,
  showAmounts: localStorage.getItem(KEYS.showAmounts) === "1"
};

const el = {
  syncStatus: document.querySelector("#syncStatus"),
  debtList: document.querySelector("#debtList"),
  emptyState: document.querySelector("#emptyState"),
  friendList: document.querySelector("#friendList"),
  priorityLegend: document.querySelector("#priorityLegend"),
  priorityFilterIndicator: document.querySelector("#priorityFilterIndicator"),
  friendsEmpty: document.querySelector("#friendsEmpty"),
  debtDialog: document.querySelector("#debtDialog"),
  debtForm: document.querySelector("#debtForm"),
  debtDialogTitle: document.querySelector("#debtDialogTitle"),
  friendName: document.querySelector("#friendName"),
  amount: document.querySelector("#amount"),
  description: document.querySelector("#description"),
  formError: document.querySelector("#formError"),
  deleteButton: document.querySelector("#deleteButton"),
  settingsDialog: document.querySelector("#settingsDialog"),
  githubOwner: document.querySelector("#githubOwner"),
  githubRepo: document.querySelector("#githubRepo"),
  githubToken: document.querySelector("#githubToken"),
  settingsError: document.querySelector("#settingsError"),
  settingsStatus: document.querySelector("#settingsStatus"),
  installCard: document.querySelector("#installCard"),
  installButton: document.querySelector("#installButton"),
  showInstall: document.querySelector("#showInstall"),
  controlDialog: document.querySelector("#controlDialog"),
  controlSyncStatus: document.querySelector("#controlSyncStatus"),
  showAmountsToggle: document.querySelector("#showAmountsToggle"),
  welcomeScreen: document.querySelector("#welcomeScreen"),
  welcomeToggle: document.querySelector("#welcomeToggle")
};

function loadDebts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEYS.debts) || "[]");
    return normalizeDebts(parsed);
  } catch {
    return [];
  }
}

function normalizeDebts(value) {
  const list = Array.isArray(value) ? value : (value && Array.isArray(value.debts) ? value.debts : []);
  return list
    .filter((d) => d && typeof d === "object")
    .map((d) => ({
      id: d.id ?? crypto.randomUUID(),
      friendName: String(d.friendName || "").trim(),
      direction: d.direction === "owed" ? "owed" : "owe",
      amountCents: Math.max(0, Math.round(Number(d.amountCents) || 0)),
      description: String(d.description || ""),
      priority: normalizePriority(d.priority),
      createdAt: d.createdAt || new Date().toISOString(),
      updatedAt: d.updatedAt || d.createdAt || new Date().toISOString(),
      paidAt: d.paidAt || null
    }))
    .filter((d) => d.friendName && d.amountCents > 0);
}

function saveLocal(markPending = true) {
  localStorage.setItem(KEYS.debts, JSON.stringify(state.debts));
  if (markPending && getToken()) localStorage.setItem(KEYS.pending, "1");
}

function getToken() { return localStorage.getItem(KEYS.token) || ""; }
function getOwner() { return (localStorage.getItem(KEYS.owner) || DEFAULT_OWNER).trim(); }
function getRepo() { return (localStorage.getItem(KEYS.repo) || DEFAULT_REPO).trim(); }
function isPending() { return localStorage.getItem(KEYS.pending) === "1"; }

function formatEuro(cents) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function amountText(key, cents) {
  return state.showAmounts || state.revealed.has(key) ? formatEuro(cents) : "•••• €";
}

function openTotals() {
  return state.debts.reduce((totals, d) => {
    if (!d.paidAt) totals[d.direction] += d.amountCents;
    return totals;
  }, { owe: 0, owed: 0 });
}

function openPriorityCounts() {
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const d of state.debts) if (!d.paidAt) counts[normalizePriority(d.priority)] += 1;
  return counts;
}

function filteredDebts() {
  const byNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
  const byPriority = (list) => state.priorityFilter
    ? list.filter((d) => normalizePriority(d.priority) === state.priorityFilter)
    : list;
  if (state.filter === "paid") {
    return byPriority(state.debts.filter((d) => d.paidAt)).sort(byNewest);
  }
  // Tra gli aperti: prima i rossi, poi i gialli, poi i verdi; a parità, i più recenti.
  const open = state.debts.filter((d) => !d.paidAt).sort((a, b) =>
    (PRIORITIES[normalizePriority(a.priority)].rank - PRIORITIES[normalizePriority(b.priority)].rank) || byNewest(a, b));
  if (state.filter === "open") return byPriority(open);
  return byPriority(open.filter((d) => d.direction === state.filter));
}

function reminderMessage(debt) {
  const priority = normalizePriority(debt.priority);
  const amount = formatEuro(debt.amountCents);
  const reason = debt.description ? ` per ${debt.description}` : "";
  if (debt.direction === "owed") {
    // L'amico deve dare i soldi a Kevin: messaggio da mandare all'amico.
    if (priority === "red") return `Ciao ${debt.friendName}, ho bisogno di saldare subito i ${amount}${reason}. Riesci a darmeli appena possibile? Fammi sapere, grazie!`;
    if (priority === "yellow") return `Ciao ${debt.friendName}, ti ricordo i ${amount}${reason}. È di media importanza: riesci a saldarlo appena puoi? Grazie!`;
    return `Ciao ${debt.friendName}, ti ricordo con calma i ${amount}${reason}. Non c'è fretta: saldalo quando puoi. Grazie!`;
  }
  // Kevin deve dare i soldi all'amico: messaggio all'amico per dirgli che lo salda.
  if (priority === "red") return `Ciao ${debt.friendName}, devo saldarti subito i ${amount}${reason}. Dimmi come preferisci riceverli e te li do appena possibile. Grazie per la pazienza!`;
  if (priority === "yellow") return `Ciao ${debt.friendName}, ti devo ${amount}${reason}. Voglio saldarlo presto: dimmi come preferisci riceverli. Grazie!`;
  return `Ciao ${debt.friendName}, ti devo ${amount}${reason}. Non è urgente, ma non me lo dimentico: te lo saldo appena posso. Grazie!`;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) throw new Error("Copia non riuscita");
}

async function shareReminder(debt, button) {
  const text = reminderMessage(debt);
  const original = button.textContent;
  const feedback = (label) => {
    button.textContent = label;
    setTimeout(() => { button.textContent = original; }, 2200);
  };
  // Su iPhone si apre il foglio di condivisione; Kevin sceglie lui dove mandarlo.
  if (navigator.share && (!navigator.canShare || navigator.canShare({ text }))) {
    try {
      await navigator.share({ title: "debiti", text });
      feedback("Promemoria pronto ✓");
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return; // Kevin ha annullato: non fare altro.
      // Se la condivisione fallisce, si passa alla copia qui sotto.
    }
  }
  try {
    await copyText(text);
    feedback("Copiato ✓");
    el.syncStatus.textContent = "Promemoria copiato: incollalo dove vuoi mandarlo.";
  } catch {
    el.syncStatus.textContent = `Promemoria: ${text}`;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function render() {
  const totals = openTotals();
  document.querySelector('[data-reveal="total-owe"]').textContent = amountText("total-owe", totals.owe);
  document.querySelector('[data-reveal="total-owed"]').textContent = amountText("total-owed", totals.owed);

  document.querySelectorAll("[data-filter]").forEach((button) => {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const counts = openPriorityCounts();
  el.priorityLegend.innerHTML = ["green", "yellow", "red"].map((key) => {
    const info = PRIORITIES[key];
    const active = state.priorityFilter === key;
    return `<button type="button" class="priority-pill priority-${key}${active ? " is-active" : ""}"
      data-priority-filter="${key}" aria-pressed="${active}"
      aria-label="${active ? "Mostra tutti i colori" : `Vedi solo i movimenti ${info.label.toLowerCase()}`}: ${info.label}, ${info.detail}, ${counts[key]} aperti">
      <span class="priority-dot" aria-hidden="true"></span>
      <span class="priority-pill-text"><strong>${info.label}</strong><small>${info.detail}</small></span>
      <span class="priority-count" aria-hidden="true">${counts[key]}</span>
    </button>`;
  }).join("");

  const filterEmoji = { green: "🟢", yellow: "🟡", red: "🔴" };
  el.priorityFilterIndicator.hidden = !state.priorityFilter;
  if (state.priorityFilter) {
    const info = PRIORITIES[state.priorityFilter];
    el.priorityFilterIndicator.className = `priority-filter-indicator priority-${state.priorityFilter}`;
    el.priorityFilterIndicator.textContent = `Filtro: ${filterEmoji[state.priorityFilter]} ${info.label} ×`;
    el.priorityFilterIndicator.setAttribute("aria-label", `Filtro colore ${info.label} attivo. Tocca per vedere tutti i colori.`);
  }

  const debts = filteredDebts();
  el.emptyState.hidden = debts.length > 0;
  el.emptyState.textContent = state.priorityFilter
    ? `Nessun movimento ${PRIORITIES[state.priorityFilter].label.toLowerCase()} qui. Tocca la × sul filtro qui sopra per vedere tutti.`
    : "Nessun movimento qui. Tocca \u201C+ Nuovo debito\u201D in basso per aggiungerne uno.";
  el.debtList.innerHTML = debts.map((d) => {
    const key = `debt-${d.id}`;
    const directionLabel = d.direction === "owe" ? "Devo dare" : "Devo ricevere";
    const priority = normalizePriority(d.priority);
    const priorityInfo = PRIORITIES[priority];
    const meta = [d.description, formatDate(d.createdAt), d.paidAt ? `Saldato il ${formatDate(d.paidAt)}` : ""]
      .filter(Boolean).join(" · ");
    return `
      <article class="debt-card priority-card-${priority} ${d.paidAt ? "is-paid" : ""}">
        <div class="debt-main">
          <div>
            <div class="debt-tags">
              <p class="direction ${d.direction}">${directionLabel}</p>
              <p class="priority-badge priority-${priority}" aria-label="Priorità ${priorityInfo.label}: ${priorityInfo.detail}"><span class="priority-dot" aria-hidden="true"></span>${priorityInfo.label} · ${priorityInfo.detail}</p>
            </div>
            <h3 class="debt-name">${escapeHtml(d.friendName)}</h3>
            ${meta ? `<p class="debt-meta">${escapeHtml(meta)}</p>` : ""}
          </div>
          <button class="amount debt-amount" type="button" data-reveal="${escapeHtml(key)}"
            aria-label="Mostra o nascondi l'importo per ${escapeHtml(d.friendName)}">${amountText(key, d.amountCents)}</button>
        </div>
        <div class="quick-color" role="group" aria-label="Cambia colore per ${escapeHtml(d.friendName)}">
          <span class="quick-color-label">Colore:</span>
          ${["green", "yellow", "red"].map((key) => `
            <button type="button" class="quick-dot priority-${key}${key === priority ? " is-active" : ""}"
              data-action="set-priority" data-id="${escapeHtml(d.id)}" data-priority="${key}"
              aria-pressed="${key === priority}"
              aria-label="Segna ${escapeHtml(d.friendName)} come ${PRIORITIES[key].label.toLowerCase()} (${PRIORITIES[key].detail})">${key === priority ? "✓" : ""}</button>`).join("")}
          <span class="quick-color-now">${priorityInfo.label} · ${priorityInfo.detail}</span>
        </div>
        <div class="debt-actions">
          ${d.paidAt ? "" : `<button class="ghost-button reminder-button" type="button" data-action="reminder" data-id="${escapeHtml(d.id)}" aria-label="Prepara il promemoria ${priorityInfo.label.toLowerCase()} per ${escapeHtml(d.friendName)}">Promemoria</button>`}
          <button class="ghost-button" type="button" data-action="toggle-paid" data-id="${escapeHtml(d.id)}">
            ${d.paidAt ? "Riapri" : "Pagato"}
          </button>
          <button class="ghost-button" type="button" data-action="edit" data-id="${escapeHtml(d.id)}">Modifica</button>
          <button class="danger-button" type="button" data-action="delete" data-id="${escapeHtml(d.id)}">Elimina</button>
        </div>
      </article>`;
  }).join("");

  const byFriend = new Map();
  for (const d of state.debts) {
    if (d.paidAt) continue;
    const key = d.friendName.toLocaleLowerCase("it-IT");
    if (!byFriend.has(key)) byFriend.set(key, { name: d.friendName, owe: 0, owed: 0 });
    byFriend.get(key)[d.direction] += d.amountCents;
  }
  const friends = [...byFriend.values()].sort((a, b) => a.name.localeCompare(b.name, "it-IT"));
  el.friendsEmpty.hidden = friends.length > 0;
  const friendsCount = document.querySelector("#friendsCount");
  if (friendsCount) friendsCount.textContent = friends.length ? String(friends.length) : "";
  el.friendList.innerHTML = friends.map((f) => {
    const base = `friend-${f.name.toLocaleLowerCase("it-IT")}`;
    const rows = [];
    if (f.owe) rows.push(`<span><small>Devo dare</small><br><button class="amount" type="button" data-reveal="${escapeHtml(base + "-owe")}">${amountText(base + "-owe", f.owe)}</button></span>`);
    if (f.owed) rows.push(`<span><small>Devo ricevere</small><br><button class="amount" type="button" data-reveal="${escapeHtml(base + "-owed")}">${amountText(base + "-owed", f.owed)}</button></span>`);
    return `<article class="friend-card"><h3>${escapeHtml(f.name)}</h3><div class="friend-sums">${rows.join("")}</div></article>`;
  }).join("");

  renderSyncStatus();
}

function renderSyncStatus(message) {
  if (message) {
    el.syncStatus.textContent = message;
    el.settingsStatus.textContent = message;
    el.controlSyncStatus.textContent = message;
    return;
  }
  let text;
  if (!getToken()) text = "Dati solo su questo dispositivo.";
  else if (!navigator.onLine) text = "Offline: le modifiche restano su questo dispositivo e si sincronizzeranno al ritorno online.";
  else if (state.syncing) text = "Sincronizzazione con GitHub in corso…";
  else if (isPending()) text = "Modifiche da sincronizzare con GitHub.";
  else text = "Sincronizzato con GitHub.";
  el.syncStatus.textContent = text;
  el.settingsStatus.textContent = text;
  el.controlSyncStatus.textContent = text;
}

function parseAmountToCents(raw) {
  const cleaned = String(raw).trim().replace(/\s/g, "").replace("€", "");
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(cleaned)) return null;
  const [euros, cents = ""] = cleaned.replace(",", ".").split(".");
  const total = Number(euros) * 100 + Number(cents.padEnd(2, "0"));
  return total > 0 ? total : null;
}

function centsToInput(cents) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function openDebtDialog(debt = null) {
  state.editingId = debt ? debt.id : null;
  el.debtDialogTitle.textContent = debt ? "Modifica movimento" : "Nuovo movimento";
  el.friendName.value = debt ? debt.friendName : "";
  el.amount.value = debt ? centsToInput(debt.amountCents) : "";
  el.description.value = debt ? debt.description : "";
  document.querySelector(`input[name="direction"][value="${debt ? debt.direction : "owe"}"]`).checked = true;
  document.querySelector(`input[name="priority"][value="${debt ? normalizePriority(debt.priority) : "green"}"]`).checked = true;
  el.deleteButton.hidden = !debt;
  el.formError.hidden = true;
  openSheet(el.debtDialog);
}

function openSheet(dialog) {
  document.body.classList.add("sheet-open");
  if (!dialog.open) dialog.showModal();
}

function closeDialog(dialog) { if (dialog.open) dialog.close(); }

function syncSheetLock() {
  const anyOpen = document.querySelector("dialog[open]");
  document.body.classList.toggle("sheet-open", Boolean(anyOpen));
}

/* Su iPhone la tastiera riduce l'area visibile: la scheda segue visualViewport. */
function syncAppHeight() {
  const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty("--app-height", `${Math.round(height)}px`);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", syncAppHeight);
  window.visualViewport.addEventListener("scroll", syncAppHeight);
}
window.addEventListener("orientationchange", () => setTimeout(syncAppHeight, 120));
syncAppHeight();

document.addEventListener("focusin", (event) => {
  if (!event.target.matches("input")) return;
  setTimeout(() => {
    event.target.scrollIntoView({ block: "center", behavior: "smooth" });
  }, 320);
});

function mutate(mutator) {
  mutator();
  saveLocal(true);
  render();
  scheduleSync();
}

function scheduleSync() {
  if (!getToken() || !navigator.onLine) return;
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(() => { syncNow().catch(() => {}); }, 700);
}

/* ---------- GitHub Contents API ---------- */

function githubHeaders(token) {
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

function contentsUrl(owner, repo) {
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${DATA_PATH}`;
}

function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}

function decodeBase64Utf8(base64) {
  const binary = atob(String(base64).replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function fetchRemote(owner, repo, token) {
  const response = await fetch(contentsUrl(owner, repo), { headers: githubHeaders(token), cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await githubError(response));
  const data = await response.json();
  const text = decodeBase64Utf8(data.content || "");
  return { sha: data.sha, debts: normalizeDebts(JSON.parse(text || "[]")) };
}

async function putRemote(owner, repo, token, debts, sha) {
  const body = {
    message: "Aggiorna i dati di debiti",
    content: encodeBase64Utf8(JSON.stringify({ version: 1, debts }, null, 2) + "\n")
  };
  if (sha) body.sha = sha;
  const response = await fetch(contentsUrl(owner, repo), {
    method: "PUT",
    headers: { ...githubHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const error = new Error(await githubError(response));
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  return data.content && data.content.sha;
}

async function githubError(response) {
  let detail = "";
  try { detail = (await response.json()).message || ""; } catch { /* risposta non JSON */ }
  if (response.status === 401 || response.status === 403) {
    return "GitHub ha rifiutato il token. Controlla che sia valido, limitato alla repository privata dei dati e con permesso Contents in lettura e scrittura.";
  }
  if (response.status === 404) return "Repository o file non trovato. Controlla proprietario, nome della repository privata e accesso del token.";
  return `Errore GitHub (${response.status})${detail ? ": " + detail : ""}.`;
}

function mergeDebts(local, remote) {
  const byId = new Map();
  for (const d of [...remote, ...local]) {
    const key = String(d.id);
    const existing = byId.get(key);
    if (!existing || String(d.updatedAt) >= String(existing.updatedAt)) byId.set(key, d);
  }
  return [...byId.values()];
}

async function connectAndSync(owner, repo, token) {
  const remote = await fetchRemote(owner, repo, token);
  if (!remote) {
    const sha = await putRemote(owner, repo, token, state.debts, null);
    if (sha) localStorage.setItem(KEYS.sha, sha);
  } else {
    const merged = mergeDebts(state.debts, remote.debts);
    const changed = JSON.stringify(merged) !== JSON.stringify(remote.debts);
    state.debts = merged;
    localStorage.setItem(KEYS.sha, remote.sha);
    if (changed || isPending()) {
      const sha = await putRemote(owner, repo, token, state.debts, remote.sha);
      if (sha) localStorage.setItem(KEYS.sha, sha);
    }
  }
  localStorage.removeItem(KEYS.pending);
  saveLocal(false);
  render();
}

async function syncNow() {
  const token = getToken();
  if (!token || state.syncing) { renderSyncStatus(); return; }
  if (!navigator.onLine) { renderSyncStatus(); return; }
  state.syncing = true;
  renderSyncStatus();
  try {
    const owner = getOwner();
    const repo = getRepo();
    const sha = localStorage.getItem(KEYS.sha) || null;
    try {
      const newSha = await putRemote(owner, repo, token, state.debts, sha);
      if (newSha) localStorage.setItem(KEYS.sha, newSha);
    } catch (error) {
      if (error.status !== 409 && error.status !== 422) throw error;
      // Conflitto: ricarica la versione remota, uniscila alla locale e riprova una volta.
      const remote = await fetchRemote(owner, repo, token);
      if (remote) {
        state.debts = mergeDebts(state.debts, remote.debts);
        const newSha = await putRemote(owner, repo, token, state.debts, remote.sha);
        if (newSha) localStorage.setItem(KEYS.sha, newSha);
      } else {
        const newSha = await putRemote(owner, repo, token, state.debts, null);
        if (newSha) localStorage.setItem(KEYS.sha, newSha);
      }
    }
    localStorage.removeItem(KEYS.pending);
    saveLocal(false);
    render();
    renderSyncStatus("Dati sincronizzati con la repository privata GitHub.");
  } catch (error) {
    localStorage.setItem(KEYS.pending, "1");
    renderSyncStatus(`Sincronizzazione non riuscita. ${error.message} Le modifiche restano salvate su questo dispositivo.`);
    throw error;
  } finally {
    state.syncing = false;
  }
}

/* ---------- Eventi ---------- */

document.addEventListener("click", (event) => {
  const reveal = event.target.closest("[data-reveal]");
  if (reveal) {
    const key = reveal.dataset.reveal;
    if (state.revealed.has(key)) state.revealed.delete(key); else state.revealed.add(key);
    render();
    return;
  }
  const clearPriority = event.target.closest("[data-clear-priority-filter]");
  if (clearPriority) {
    state.priorityFilter = null;
    render();
    return;
  }
  const priorityPill = event.target.closest("[data-priority-filter]");
  if (priorityPill) {
    const key = priorityPill.dataset.priorityFilter;
    state.priorityFilter = state.priorityFilter === key ? null : key;
    if (state.priorityFilter && state.filter === "paid") state.filter = "open";
    render();
    return;
  }
  const filter = event.target.closest("[data-filter]");
  if (filter) { state.filter = filter.dataset.filter; render(); return; }

  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const debt = state.debts.find((d) => String(d.id) === actionButton.dataset.id);
    if (!debt) return;
    if (actionButton.dataset.action === "set-priority") {
      const next = normalizePriority(actionButton.dataset.priority);
      if (next !== normalizePriority(debt.priority)) {
        mutate(() => { debt.priority = next; debt.updatedAt = new Date().toISOString(); });
      }
      return;
    }
    if (actionButton.dataset.action === "edit") openDebtDialog(debt);
    if (actionButton.dataset.action === "reminder" && !debt.paidAt) shareReminder(debt, actionButton);
    if (actionButton.dataset.action === "toggle-paid") {
      mutate(() => {
        debt.paidAt = debt.paidAt ? null : new Date().toISOString();
        debt.updatedAt = new Date().toISOString();
      });
    }
    if (actionButton.dataset.action === "delete") {
      if (confirm(`Eliminare il movimento con ${debt.friendName}?`)) {
        mutate(() => { state.debts = state.debts.filter((d) => d.id !== debt.id); });
      }
    }
  }
});

document.querySelector("#addButtonThumb").addEventListener("click", () => openDebtDialog());
document.querySelectorAll("dialog.sheet").forEach((dialog) => {
  dialog.addEventListener("close", syncSheetLock);
  dialog.addEventListener("cancel", () => setTimeout(syncSheetLock, 0));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog(dialog);
  });
});
document.querySelectorAll("dialog.sheet .sheet-grabber").forEach((grabber) => {
  let startY = null;
  grabber.addEventListener("pointerdown", (event) => { startY = event.clientY; });
  grabber.addEventListener("pointermove", (event) => {
    if (startY !== null && event.clientY - startY > 70) {
      startY = null;
      closeDialog(grabber.closest("dialog"));
    }
  });
  grabber.addEventListener("pointerup", () => { startY = null; });
  grabber.addEventListener("pointercancel", () => { startY = null; });
});
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => closeDialog(button.closest("dialog")));
});

el.debtForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const friendName = el.friendName.value.trim();
  const amountCents = parseAmountToCents(el.amount.value);
  const direction = document.querySelector('input[name="direction"]:checked').value;
  const priority = normalizePriority(document.querySelector('input[name="priority"]:checked')?.value);
  const description = el.description.value.trim();
  if (!friendName || amountCents === null) {
    el.formError.textContent = "Inserisci il nome dell'amico e un importo valido, per esempio 12,50.";
    el.formError.hidden = false;
    return;
  }
  const now = new Date().toISOString();
  mutate(() => {
    if (state.editingId !== null) {
      const debt = state.debts.find((d) => d.id === state.editingId);
      if (debt) Object.assign(debt, { friendName, direction, amountCents, description, priority, updatedAt: now });
    } else {
      state.debts.unshift({
        id: crypto.randomUUID(), friendName, direction, amountCents, description, priority,
        createdAt: now, updatedAt: now, paidAt: null
      });
    }
  });
  closeDialog(el.debtDialog);
});

el.deleteButton.addEventListener("click", () => {
  const debt = state.debts.find((d) => d.id === state.editingId);
  if (debt && confirm(`Eliminare il movimento con ${debt.friendName}?`)) {
    mutate(() => { state.debts = state.debts.filter((d) => d.id !== debt.id); });
    closeDialog(el.debtDialog);
  }
});

/* Impostazioni a elenco: tutte chiuse, si apre solo la riga toccata. */
function closeControlItems() {
  el.controlDialog.querySelectorAll(".control-item-head").forEach((head) => {
    head.setAttribute("aria-expanded", "false");
    const body = document.getElementById(head.getAttribute("aria-controls"));
    if (body) body.hidden = true;
  });
  hideInstallCard();
}
el.controlDialog.querySelectorAll(".control-item-head").forEach((head) => {
  head.addEventListener("click", () => {
    const body = document.getElementById(head.getAttribute("aria-controls"));
    const willOpen = body.hidden;
    closeControlItems();
    if (willOpen) {
      body.hidden = false;
      head.setAttribute("aria-expanded", "true");
    }
  });
});

document.querySelector("#controlButton").addEventListener("click", () => {
  closeControlItems();
  syncControlPanel();
  renderSyncStatus();
  openSheet(el.controlDialog);
});

document.querySelector("#openGithubButton").addEventListener("click", () => {
  el.githubOwner.value = getOwner();
  el.githubRepo.value = getRepo();
  el.githubToken.value = getToken();
  el.settingsError.hidden = true;
  renderSyncStatus();
  closeDialog(el.controlDialog);
  openSheet(el.settingsDialog);
});

/* ---------- Pannello di controllo: tema e importi ---------- */

function getTheme() {
  const saved = localStorage.getItem(KEYS.theme);
  return saved === "light" || saved === "dark" ? saved : "auto";
}

function applyTheme(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  const dark = theme === "dark" ||
    (theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.content = dark ? "#0d0c0b" : "#fffdfb";
  });
}

function syncControlPanel() {
  document.querySelector(`input[name="theme"][value="${getTheme()}"]`).checked = true;
  el.showAmountsToggle.checked = state.showAmounts;
  el.welcomeToggle.checked = localStorage.getItem(KEYS.welcome) !== "0";
}

document.querySelectorAll('input[name="theme"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    if (!radio.checked) return;
    if (radio.value === "auto") localStorage.removeItem(KEYS.theme);
    else localStorage.setItem(KEYS.theme, radio.value);
    applyTheme(radio.value);
  });
});

el.showAmountsToggle.addEventListener("change", () => {
  state.showAmounts = el.showAmountsToggle.checked;
  if (state.showAmounts) localStorage.setItem(KEYS.showAmounts, "1");
  else localStorage.removeItem(KEYS.showAmounts);
  render();
});

applyTheme(getTheme());

/* ---------- Schermata di benvenuto ---------- */
/* A ogni apertura: icona grande e pulsante Entra, niente debiti in vista.
   La sync parte comunque dietro. Si può spegnere dalle Impostazioni. */
if (localStorage.getItem(KEYS.welcome) === "0") {
  el.welcomeScreen.hidden = true;
} else {
  document.body.classList.add("welcome-open");
  setTimeout(() => document.querySelector("#welcomeEnter").focus({ preventScroll: true }), 60);
}
document.querySelector("#welcomeEnter").addEventListener("click", () => {
  el.welcomeScreen.classList.add("is-leaving");
  setTimeout(() => {
    el.welcomeScreen.hidden = true;
    el.welcomeScreen.classList.remove("is-leaving");
    document.body.classList.remove("welcome-open");
  }, 320);
});
el.welcomeToggle.addEventListener("change", () => {
  if (el.welcomeToggle.checked) localStorage.removeItem(KEYS.welcome);
  else localStorage.setItem(KEYS.welcome, "0");
});

document.querySelector("#connectButton").addEventListener("click", async () => {
  const owner = el.githubOwner.value.trim();
  const repo = el.githubRepo.value.trim();
  const token = el.githubToken.value.trim();
  el.settingsError.hidden = true;
  if (!owner || !repo || !token) {
    el.settingsError.textContent = "Inserisci proprietario, repository privata e token GitHub.";
    el.settingsError.hidden = false;
    return;
  }
  if (!navigator.onLine) {
    el.settingsError.textContent = "Sei offline: il primo collegamento richiede la connessione.";
    el.settingsError.hidden = false;
    return;
  }
  renderSyncStatus("Collegamento a GitHub in corso…");
  try {
    await connectAndSync(owner, repo, token);
    localStorage.setItem(KEYS.owner, owner);
    localStorage.setItem(KEYS.repo, repo);
    localStorage.setItem(KEYS.token, token);
    render();
    renderSyncStatus("Collegato: dati sincronizzati con la repository privata GitHub.");
  } catch (error) {
    el.settingsError.textContent = error.message;
    el.settingsError.hidden = false;
    renderSyncStatus();
  }
});

document.querySelector("#syncNowButton").addEventListener("click", () => {
  syncNow().catch(() => {});
});

document.querySelector("#disconnectButton").addEventListener("click", () => {
  localStorage.removeItem(KEYS.token);
  localStorage.removeItem(KEYS.sha);
  localStorage.removeItem(KEYS.pending);
  el.githubToken.value = "";
  render();
  renderSyncStatus("GitHub scollegato. I dati restano su questo dispositivo e nella repository privata.");
});

window.addEventListener("online", () => { renderSyncStatus(); scheduleSync(); });
window.addEventListener("offline", renderSyncStatus);

/* ---------- Installazione PWA ---------- */
/* La scheda NON appare più da sola: si apre solo dal pannello
   Impostazioni, con "Mostra come" nella riga Installa debiti. */

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
}
function showInstallCard() {
  el.installCard.hidden = !el.installCard.hidden;
  if (!el.installCard.hidden) {
    el.installCard.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
function hideInstallCard() {
  el.installCard.hidden = true;
}
if (isStandalone()) document.querySelector("#installRow").hidden = true;
el.showInstall.addEventListener("click", showInstallCard);
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.deferredInstall = event;
  el.installButton.hidden = false;
  // Niente apertura automatica: il pulsante si trova nella scheda,
  // che Kevin apre dal pannello Impostazioni quando vuole.
});
el.installButton.addEventListener("click", async () => {
  if (!state.deferredInstall) return;
  await state.deferredInstall.prompt();
  state.deferredInstall = null;
  el.installButton.hidden = true;
  hideInstallCard();
});
document.querySelector("#dismissInstall").addEventListener("click", hideInstallCard);
document.querySelector("#closeInstall").addEventListener("click", hideInstallCard);

if ("serviceWorker" in navigator) {
  /* updateViaCache:"none" + update(): a ogni apertura controlliamo se c'è
     un service worker nuovo, senza fidarci della cache HTTP. Quando il
     nuovo service worker prende il controllo (skipWaiting + clients.claim
     in sw.js) ricarichiamo una sola volta, così Kevin vede subito la
     versione aggiornata senza cancellare l'app: dati e token in
     localStorage non vengono toccati. Niente ricarica alla prima
     installazione o mentre una finestra di modifica è aperta. */
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloadingForUpdate) return;
    if (document.querySelector("dialog[open]")) return;
    reloadingForUpdate = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then((registration) => registration.update())
      .catch(() => {});
  });
}

render();
if (getToken() && navigator.onLine && isPending()) scheduleSync();
