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
  welcome: "buckme.welcome",
  categories: "buckme.categories.v1"
};

const DEFAULT_CATEGORIES = [
  { id: "cibo", name: "Cibo", icon: "🍕" },
  { id: "svago", name: "Svago", icon: "🎉" },
  { id: "trasporti", name: "Trasporti", icon: "🚗" },
  { id: "casa", name: "Casa", icon: "🏠" },
  { id: "spesa", name: "Spesa", icon: "🛒" },
  { id: "altro", name: "Altro", icon: "📦" }
];
const CATEGORY_ICONS = ["⭐", "🎮", "⚽", "✈️", "💊", "🎁", "📚", "💼", "🐶", "🎵"];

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
  categories: loadCategories(),
  filter: "open",
  view: "home",
  priorityFilter: null,
  categoryFilter: null,
  editingCategoryId: null,
  categoryDetailId: null,
  budgetEditingId: null,
  revealed: new Set(),
  query: "",
  detailId: null,
  undoSnapshot: null,
  undoTimer: null,
  prevTotals: null,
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
  categoryFilterIndicator: document.querySelector("#categoryFilterIndicator"),
  categoriesBody: document.querySelector("#categoriesBody"),
  categoryChips: document.querySelector("#categoryChips"),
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
  welcomeToggle: document.querySelector("#welcomeToggle"),
  searchToggle: document.querySelector("#searchToggle"),
  searchRow: document.querySelector("#searchRow"),
  searchInput: document.querySelector("#searchInput"),
  statsBody: document.querySelector("#statsBody"),
  detailDialog: document.querySelector("#detailDialog"),
  detailBody: document.querySelector("#detailBody"),
  categoryDialog: document.querySelector("#categoryDialog"),
  categoryDetailBody: document.querySelector("#categoryDetailBody"),
  paymentDialog: document.querySelector("#paymentDialog"),
  paymentForm: document.querySelector("#paymentForm"),
  paymentAmount: document.querySelector("#paymentAmount"),
  paymentDate: document.querySelector("#paymentDate"),
  paymentError: document.querySelector("#paymentError"),
  paymentHint: document.querySelector("#paymentHint"),
  undoToast: document.querySelector("#undoToast"),
  undoText: document.querySelector("#undoText")
};

function loadDebts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEYS.debts) || "[]");
    return normalizeDebts(parsed);
  } catch {
    return [];
  }
}

function loadCategories() {
  try {
    return normalizeCategories(JSON.parse(localStorage.getItem(KEYS.categories) || "null"));
  } catch {
    return normalizeCategories(null);
  }
}

/* PURE-LOGIC-START */
function normalizePayments(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((pay) => pay && typeof pay === "object")
    .map((pay) => ({
      id: pay.id ?? crypto.randomUUID(),
      amountCents: Math.max(0, Math.round(Number(pay.amountCents) || 0)),
      at: pay.at || new Date().toISOString()
    }))
    .filter((pay) => pay.amountCents > 0)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
function paidCentsOf(debt) {
  return normalizePayments(debt.payments).reduce((sum, pay) => sum + pay.amountCents, 0);
}
function remainingCentsOf(debt) {
  if (debt.paidAt && paidCentsOf(debt) === 0) return 0;
  return Math.max(0, debt.amountCents - paidCentsOf(debt));
}
function isOpenDebt(debt) {
  return !debt.paidAt && remainingCentsOf(debt) > 0;
}
function splitCents(totalCents, count) {
  const base = Math.floor(totalCents / count);
  const rest = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0));
}
function normalizeCategories(value) {
  const custom = value && Array.isArray(value.custom) ? value.custom : [];
  const budgets = {};
  if (value && value.budgets && typeof value.budgets === "object") {
    for (const [id, b] of Object.entries(value.budgets)) {
      if (b && typeof b === "object" && Number(b.amountCents) > 0) {
        budgets[id] = { amountCents: Math.round(Number(b.amountCents)), updatedAt: b.updatedAt || "" };
      } else if (b && typeof b === "object" && b.deleted) {
        budgets[id] = { amountCents: 0, deleted: true, updatedAt: b.updatedAt || "" };
      }
    }
  }
  return {
    custom: custom.filter((c) => c && typeof c === "object" && c.id)
      .map((c) => ({
        id: String(c.id),
        name: String(c.name || "").trim().slice(0, 40),
        icon: String(c.icon || "⭐").slice(0, 4),
        updatedAt: c.updatedAt || "",
        deleted: Boolean(c.deleted)
      }))
      .filter((c) => c.deleted || c.name),
    budgets,
    updatedAt: (value && value.updatedAt) || ""
  };
}
function allCategories(categories) {
  const custom = normalizeCategories(categories).custom.filter((c) => !c.deleted);
  return [...DEFAULT_CATEGORIES, ...custom];
}
function categoryOf(debt, categories) {
  const id = debt && debt.category ? String(debt.category) : "altro";
  return allCategories(categories).find((c) => c.id === id) ||
    DEFAULT_CATEGORIES.find((c) => c.id === "altro");
}
function budgetSpentCents(debts, categoryId, yearMonth) {
  return debts
    .filter((d) => String(d.category || "altro") === categoryId &&
      String(d.createdAt || "").slice(0, 7) === yearMonth)
    .reduce((sum, d) => sum + d.amountCents, 0);
}
function mergeCategories(local, remote) {
  const a = normalizeCategories(local);
  const b = normalizeCategories(remote);
  const customById = new Map();
  for (const c of [...b.custom, ...a.custom]) {
    const existing = customById.get(c.id);
    if (!existing || String(c.updatedAt) >= String(existing.updatedAt)) customById.set(c.id, c);
  }
  const budgets = {};
  for (const source of [b.budgets, a.budgets]) {
    for (const [id, budget] of Object.entries(source)) {
      if (!budgets[id] || String(budget.updatedAt) >= String(budgets[id].updatedAt)) {
        budgets[id] = budget;
      }
    }
  }
  return {
    custom: [...customById.values()],
    budgets,
    updatedAt: String(a.updatedAt) >= String(b.updatedAt) ? a.updatedAt : b.updatedAt
  };
}
function parseDataFile(parsed) {
  if (Array.isArray(parsed)) return { debts: parsed, categories: normalizeCategories(null) };
  if (parsed && typeof parsed === "object") {
    return {
      debts: Array.isArray(parsed.debts) ? parsed.debts : [],
      categories: normalizeCategories(parsed.categories)
    };
  }
  return { debts: [], categories: normalizeCategories(null) };
}
function matchesSearch(debt, query, categories) {
  const q = String(query || "").trim().toLocaleLowerCase("it-IT");
  if (!q) return true;
  return debt.friendName.toLocaleLowerCase("it-IT").includes(q) ||
    String(debt.description || "").toLocaleLowerCase("it-IT").includes(q) ||
    categoryOf(debt, categories).name.toLocaleLowerCase("it-IT").includes(q);
}
function computeStats(debts, categories) {
  const totals = { owe: 0, owed: 0 };
  const colors = { green: 0, yellow: 0, red: 0 };
  const byFriend = new Map();
  const paidByMonth = new Map();
  const byCategory = new Map();
  let paidCount = 0;
  for (const d of debts) {
    if (isOpenDebt(d)) {
      const rest = remainingCentsOf(d);
      totals[d.direction] += rest;
      colors[normalizePriority(d.priority)] += 1;
      const key = d.friendName.toLocaleLowerCase("it-IT");
      if (!byFriend.has(key)) byFriend.set(key, { name: d.friendName, owe: 0, owed: 0 });
      byFriend.get(key)[d.direction] += rest;
      const cat = categoryOf(d, categories);
      if (!byCategory.has(cat.id)) byCategory.set(cat.id, { id: cat.id, name: cat.name, icon: cat.icon, owe: 0, owed: 0, count: 0 });
      const entry = byCategory.get(cat.id);
      entry[d.direction] += rest;
      entry.count += 1;
    } else {
      paidCount += 1;
      if (d.paidAt) {
        const month = String(d.paidAt).slice(0, 7);
        paidByMonth.set(month, (paidByMonth.get(month) || 0) + 1);
      }
    }
  }
  const friends = [...byFriend.values()]
    .map((f) => ({ ...f, max: Math.max(f.owe, f.owed) }))
    .sort((a, b) => b.max - a.max).slice(0, 5);
  const months = [...paidByMonth.entries()].sort().slice(-6)
    .map(([month, count]) => ({ month, count }));
  const categoryList = [...byCategory.values()]
    .map((c) => ({ ...c, max: Math.max(c.owe, c.owed) }))
    .sort((a, b) => b.max - a.max);
  return { totals, colors, friends, months, paidCount, categories: categoryList };
}

function recentYearMonths(yearMonth, count) {
  const [y, m] = String(yearMonth).split("-").map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(y, m - 1 - i, 1);
    out.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}
function categoryInsights(debts, categories, yearMonth) {
  const cats = allCategories(categories);
  const budgets = normalizeCategories(categories).budgets;
  const byNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
  const cards = cats.map((cat) => {
    const mine = debts.filter((d) => categoryOf(d, categories).id === cat.id);
    const open = mine.filter(isOpenDebt).sort((a, b) =>
      (PRIORITIES[normalizePriority(a.priority)].rank - PRIORITIES[normalizePriority(b.priority)].rank) || byNewest(a, b));
    const paid = mine.filter((d) => !isOpenDebt(d)).sort(byNewest);
    const budget = budgets[cat.id];
    const budgetCents = budget && !budget.deleted ? budget.amountCents : 0;
    const monthCents = budgetSpentCents(debts, cat.id, yearMonth);
    const byFriend = new Map();
    for (const d of open) {
      const key = d.friendName.toLocaleLowerCase("it-IT");
      if (!byFriend.has(key)) byFriend.set(key, { name: d.friendName, owe: 0, owed: 0, count: 0 });
      const entry = byFriend.get(key);
      entry[d.direction] += remainingCentsOf(d);
      entry.count += 1;
    }
    return {
      id: cat.id, name: cat.name, icon: cat.icon,
      isCustom: normalizeCategories(categories).custom.some((c) => c.id === cat.id && !c.deleted),
      open, paid, recent: [...mine].sort(byNewest).slice(0, 3),
      openCount: open.length, paidCount: paid.length,
      oweRest: open.filter((d) => d.direction === "owe").reduce((s, d) => s + remainingCentsOf(d), 0),
      owedRest: open.filter((d) => d.direction === "owed").reduce((s, d) => s + remainingCentsOf(d), 0),
      monthCents, budgetCents, overBudget: budgetCents > 0 && monthCents > budgetCents,
      friends: [...byFriend.values()].sort((a, b) => Math.max(b.owe, b.owed) - Math.max(a.owe, a.owed)),
      trend: recentYearMonths(yearMonth, 6).map((month) => ({
        month, cents: budgetSpentCents(debts, cat.id, month)
      }))
    };
  });
  const monthTotal = cards.reduce((s, c) => s + c.monthCents, 0);
  const top = [...cards].sort((a, b) =>
    (b.monthCents - a.monthCents) || (Math.max(b.oweRest, b.owedRest) - Math.max(a.oweRest, a.owedRest)))[0] || null;
  return {
    cards, monthTotal,
    top: top && (top.monthCents > 0 || top.openCount > 0) ? top : null,
    budgetsSet: cards.filter((c) => c.budgetCents > 0).length,
    budgetsOver: cards.filter((c) => c.overBudget).length
  };
}
/* PURE-LOGIC-END */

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
      category: d.category ? String(d.category) : "altro",
      createdAt: d.createdAt || new Date().toISOString(),
      updatedAt: d.updatedAt || d.createdAt || new Date().toISOString(),
      paidAt: d.paidAt || null,
      payments: normalizePayments(d.payments)
    }))
    .filter((d) => d.friendName && d.amountCents > 0);
}

function saveLocal(markPending = true) {
  localStorage.setItem(KEYS.debts, JSON.stringify(state.debts));
  localStorage.setItem(KEYS.categories, JSON.stringify(state.categories));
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
    if (isOpenDebt(d)) totals[d.direction] += remainingCentsOf(d);
    return totals;
  }, { owe: 0, owed: 0 });
}

function openPriorityCounts() {
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const d of state.debts) if (isOpenDebt(d)) counts[normalizePriority(d.priority)] += 1;
  return counts;
}

function filteredDebts() {
  const byNewest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
  const byPriority = (list) => state.priorityFilter
    ? list.filter((d) => normalizePriority(d.priority) === state.priorityFilter)
    : list;
  const byCategory = (list) => state.categoryFilter
    ? list.filter((d) => categoryOf(d, state.categories).id === state.categoryFilter)
    : list;
  const searched = (list) => byCategory(list.filter((d) => matchesSearch(d, state.query, state.categories)));
  if (state.filter === "paid") {
    return searched(byPriority(state.debts.filter((d) => !isOpenDebt(d)))).sort(byNewest);
  }
  // Tra gli aperti: prima i rossi, poi i gialli, poi i verdi; a parità, i più recenti.
  const open = searched(state.debts.filter((d) => isOpenDebt(d))).sort((a, b) =>
    (PRIORITIES[normalizePriority(a.priority)].rank - PRIORITIES[normalizePriority(b.priority)].rank) || byNewest(a, b));
  if (state.filter === "open") return byPriority(open);
  return byPriority(open.filter((d) => d.direction === state.filter));
}

function reminderMessage(debt) {
  const priority = normalizePriority(debt.priority);
  const amount = formatEuro(remainingCentsOf(debt));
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

function buildExportText(includePaid) {
  const lines = ["debiti — riepilogo", ""];
  const open = state.debts.filter(isOpenDebt);
  const section = (title, list) => {
    lines.push(title);
    if (!list.length) lines.push("  (nessuno)");
    for (const d of list) {
      const reason = d.description ? ` — ${d.description}` : "";
      const partial = paidCentsOf(d) > 0 && isOpenDebt(d)
        ? ` (pagati ${formatEuro(paidCentsOf(d))} di ${formatEuro(d.amountCents)})` : "";
      const cat = categoryOf(d, state.categories);
      lines.push(`  • ${d.friendName} [${cat.icon} ${cat.name}]: ${formatEuro(isOpenDebt(d) ? remainingCentsOf(d) : d.amountCents)}${reason}${partial}`);
    }
    lines.push("");
  };
  section("DEVO DARE", open.filter((d) => d.direction === "owe"));
  section("DEVO RICEVERE", open.filter((d) => d.direction === "owed"));
  if (includePaid) section("SALDATI", state.debts.filter((d) => !isOpenDebt(d)));
  return lines.join("\n").trimEnd() + "\n";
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

function animateTotal(selector, key, cents) {
  const node = document.querySelector(selector);
  const visible = state.showAmounts || state.revealed.has(key);
  if (!visible) { node.textContent = "•••• €"; return; }
  const from = state.prevTotals && state.prevTotals[key] !== undefined ? state.prevTotals[key] : cents;
  if (from === cents || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    node.textContent = formatEuro(cents);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 450);
    node.textContent = formatEuro(Math.round(from + (cents - from) * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderStats() {
  const stats = computeStats(state.debts, state.categories);
  const bar = (label, cents, max, cls, key) => `
    <div class="stat-row">
      <span class="stat-label">${escapeHtml(label)}</span>
      <span class="stat-track"><span class="stat-fill ${cls}" style="width:${max ? Math.max(4, Math.round(cents / max * 100)) : 0}%"></span></span>
      <button class="amount stat-amount" type="button" data-reveal="${escapeHtml(key)}">${amountText(key, cents)}</button>
    </div>`;
  const maxTotal = Math.max(stats.totals.owe, stats.totals.owed);
  const maxFriend = Math.max(0, ...stats.friends.map((f) => f.max));
  const maxColor = Math.max(0, stats.colors.green, stats.colors.yellow, stats.colors.red);
  const maxCategory = Math.max(0, ...stats.categories.map((c) => c.max));
  const maxMonth = Math.max(0, ...stats.months.map((m) => m.count));
  const monthLabel = (month) => {
    const [y, m] = month.split("-");
    return new Intl.DateTimeFormat("it-IT", { month: "short", year: "2-digit" })
      .format(new Date(Number(y), Number(m) - 1, 1));
  };
  el.statsBody.innerHTML = `
    <h3 class="stat-title">Totali aperti (resto da saldare)</h3>
    ${bar("Devo dare", stats.totals.owe, maxTotal, "fill-owe", "stats-owe")}
    ${bar("Devo ricevere", stats.totals.owed, maxTotal, "fill-owed", "stats-owed")}
    <h3 class="stat-title">Chi pesa di più</h3>
    ${stats.friends.length ? stats.friends.map((f) => {
      const dir = f.owed >= f.owe ? "owed" : "owe";
      return bar(`${f.name} · ${dir === "owed" ? "devo ricevere" : "devo dare"}`,
        f.max, maxFriend, dir === "owed" ? "fill-owed" : "fill-owe",
        `stats-friend-${f.name.toLocaleLowerCase("it-IT")}`);
    }).join("") : '<p class="muted">Nessun movimento aperto.</p>'}
    <h3 class="stat-title">Per categoria (resto aperto) — tocca per filtrare</h3>
    ${stats.categories.length ? stats.categories.map((c) => {
      const dir = c.owed >= c.owe ? "owed" : "owe";
      return `<button type="button" class="stat-row stat-row-button" data-category-filter="${escapeHtml(c.id)}"
        aria-label="Vedi solo i movimenti ${escapeHtml(c.name)}">
        <span class="stat-label">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</span>
        <span class="stat-track"><span class="stat-fill fill-gold" style="width:${maxCategory ? Math.max(4, Math.round(c.max / maxCategory * 100)) : 0}%"></span></span>
        <span class="stat-amount-text">${amountText(`stats-cat-${c.id}`, c.max)}</span>
      </button>`;
    }).join("") : '<p class="muted">Nessun movimento aperto.</p>'}
    <h3 class="stat-title">Movimenti aperti per colore</h3>
    ${["green", "yellow", "red"].map((key) => `
      <div class="stat-row">
        <span class="stat-label"><span class="priority-dot stat-dot priority-${key}"></span>${PRIORITIES[key].label}</span>
        <span class="stat-track"><span class="stat-fill fill-${key}" style="width:${maxColor ? Math.max(4, Math.round(stats.colors[key] / maxColor * 100)) : 0}%"></span></span>
        <span class="stat-count">${stats.colors[key]}</span>
      </div>`).join("")}
    <h3 class="stat-title">Saldati nel tempo (${stats.paidCount} in totale)</h3>
    ${stats.months.length ? stats.months.map((m) => `
      <div class="stat-row">
        <span class="stat-label">${escapeHtml(monthLabel(m.month))}</span>
        <span class="stat-track"><span class="stat-fill fill-gold" style="width:${maxMonth ? Math.max(4, Math.round(m.count / maxMonth * 100)) : 0}%"></span></span>
        <span class="stat-count">${m.count}</span>
      </div>`).join("") : '<p class="muted">Nessun movimento saldato finora.</p>'}`;
}

function render() {
  const totals = openTotals();
  animateTotal('[data-reveal="total-owe"]', "total-owe", totals.owe);
  animateTotal('[data-reveal="total-owed"]', "total-owed", totals.owed);
  state.prevTotals = { "total-owe": totals.owe, "total-owed": totals.owed };
  renderStats();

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

  el.categoryFilterIndicator.hidden = !state.categoryFilter;
  if (state.categoryFilter) {
    const cat = allCategories(state.categories).find((c) => c.id === state.categoryFilter);
    el.categoryFilterIndicator.textContent = cat ? `Filtro: ${cat.icon} ${cat.name} ×` : "Filtro categoria ×";
    el.categoryFilterIndicator.setAttribute("aria-label", "Filtro categoria attivo. Tocca per vedere tutte le categorie.");
  }
  renderCategoriesPanel();
  if (el.categoryDialog && el.categoryDialog.open && state.categoryDetailId) renderCategoryDetail();

  const debts = filteredDebts();
  el.emptyState.hidden = debts.length > 0;
  el.emptyState.textContent = state.query.trim()
    ? `Nessun movimento trovato per \u201C${state.query.trim()}\u201D.`
    : state.categoryFilter
    ? "Nessun movimento in questa categoria qui. Tocca la × sul filtro qui sopra per vedere tutto."
    : state.priorityFilter
    ? `Nessun movimento ${PRIORITIES[state.priorityFilter].label.toLowerCase()} qui. Tocca la × sul filtro qui sopra per vedere tutti.`
    : "Nessun movimento qui. Tocca \u201C+ Nuovo debito\u201D in basso per aggiungerne uno.";
  el.debtList.innerHTML = debts.map((d) => {
    const key = `debt-${d.id}`;
    const directionLabel = d.direction === "owe" ? "Devo dare" : "Devo ricevere";
    const priority = normalizePriority(d.priority);
    const priorityInfo = PRIORITIES[priority];
    const meta = [d.description, formatDate(d.createdAt), d.paidAt ? `Saldato il ${formatDate(d.paidAt)}` : ""]
      .filter(Boolean).join(" · ");
    const paidCents = paidCentsOf(d);
    const remaining = remainingCentsOf(d);
    const shown = state.showAmounts || state.revealed.has(key);
    const progress = paidCents > 0 && d.amountCents > 0
      ? `<div class="progress-wrap">
           <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${Math.round(Math.min(1, paidCents / d.amountCents) * 100)}"
             aria-label="Avanzamento pagamenti per ${escapeHtml(d.friendName)}">
             <span class="progress-fill" style="width:${Math.round(Math.min(1, paidCents / d.amountCents) * 100)}%"></span>
           </div>
           <p class="progress-text">${shown
             ? `Pagati ${formatEuro(paidCents)} di ${formatEuro(d.amountCents)} · resto ${formatEuro(remaining)}`
             : "Pagamento parziale in corso"}</p>
         </div>` : "";
    return `
      <article class="debt-card priority-card-${priority} ${isOpenDebt(d) ? "" : "is-paid"}" data-card-id="${escapeHtml(d.id)}">
        <div class="debt-main">
          <div>
            <div class="debt-tags">
              <p class="direction ${d.direction}">${directionLabel}</p>
              <p class="priority-badge priority-${priority}" aria-label="Priorità ${priorityInfo.label}: ${priorityInfo.detail}"><span class="priority-dot" aria-hidden="true"></span>${priorityInfo.label} · ${priorityInfo.detail}</p>
              <p class="category-tag">${escapeHtml(categoryOf(d, state.categories).icon)} ${escapeHtml(categoryOf(d, state.categories).name)}</p>
            </div>
            <h3 class="debt-name">${escapeHtml(d.friendName)}</h3>
            ${meta ? `<p class="debt-meta">${escapeHtml(meta)}</p>` : ""}
          </div>
          <button class="amount debt-amount" type="button" data-reveal="${escapeHtml(key)}"
            aria-label="Mostra o nascondi l'importo per ${escapeHtml(d.friendName)}">${amountText(key, isOpenDebt(d) ? remaining : d.amountCents)}</button>
        </div>
        ${progress}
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
          ${isOpenDebt(d) ? `<button class="ghost-button reminder-button" type="button" data-action="reminder" data-id="${escapeHtml(d.id)}" aria-label="Prepara il promemoria ${priorityInfo.label.toLowerCase()} per ${escapeHtml(d.friendName)}">Promemoria</button>` : ""}
          <button class="ghost-button" type="button" data-action="toggle-paid" data-id="${escapeHtml(d.id)}">
            ${isOpenDebt(d) ? "Pagato" : "Riapri"}
          </button>
          <button class="ghost-button" type="button" data-action="detail" data-id="${escapeHtml(d.id)}">Dettagli</button>
          <button class="ghost-button" type="button" data-action="edit" data-id="${escapeHtml(d.id)}">Modifica</button>
          <button class="danger-button" type="button" data-action="delete" data-id="${escapeHtml(d.id)}">Elimina</button>
        </div>
      </article>`;
  }).join("");

  const byFriend = new Map();
  for (const d of state.debts) {
    if (!isOpenDebt(d)) continue;
    const key = d.friendName.toLocaleLowerCase("it-IT");
    if (!byFriend.has(key)) byFriend.set(key, { name: d.friendName, owe: 0, owed: 0 });
    byFriend.get(key)[d.direction] += remainingCentsOf(d);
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

function currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function renderCategoryChips(selectedId) {
  el.categoryChips.innerHTML = allCategories(state.categories).map((cat) => `
    <label><input type="radio" name="category" value="${escapeHtml(cat.id)}"${cat.id === selectedId ? " checked" : ""}>
      <span class="category-chip">${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</span></label>`).join("");
}

function budgetEditorHtml(card) {
  return `<div class="budget-edit" data-budget-scope>
    <label class="budget-label">Budget mensile (€)
      <input type="text" inputmode="decimal" autocomplete="off" placeholder="Nessuno"
        value="${card.budgetCents ? centsToInput(card.budgetCents) : ""}" data-budget-input="${escapeHtml(card.id)}"
        aria-label="Budget mensile per ${escapeHtml(card.name)}">
    </label>
    <button type="button" class="ghost-button budget-save" data-budget-save="${escapeHtml(card.id)}">Imposta</button>
  </div>
  <p class="muted budget-help">Conta le quote e i debiti creati nel mese in questa categoria. Campo vuoto + Imposta = niente budget.</p>`;
}

function budgetBarHtml(card, keyPrefix) {
  if (!card.budgetCents) return "";
  const pct = Math.min(100, Math.round(card.monthCents / card.budgetCents * 100));
  const key = `${keyPrefix}-${card.id}`;
  return `<div class="budget-wrap">
    <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"
      aria-label="Budget ${escapeHtml(card.name)}: ${pct}% usato questo mese">
      <span class="progress-fill${card.overBudget ? " is-over" : ""}" style="width:${pct}%"></span>
    </div>
    <p class="progress-text"><button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}">${amountText(key, card.monthCents)}</button>
      di <button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}">${amountText(key, card.budgetCents)}</button>
      questo mese${card.overBudget ? " · <strong>budget superato</strong>" : ""}</p>
  </div>`;
}

function restText(card, key) {
  const parts = [];
  if (card.oweRest) parts.push(`<span class="cat-rest-line"><small>Devo dare</small><button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-owe">${amountText(`${key}-owe`, card.oweRest)}</button></span>`);
  if (card.owedRest) parts.push(`<span class="cat-rest-line"><small>Devo ricevere</small><button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-owed">${amountText(`${key}-owed`, card.owedRest)}</button></span>`);
  return parts.length ? parts.join("") : `<span class="cat-rest-line"><small>Resto aperto</small><span class="cat-zero">Niente</span></span>`;
}

function miniMovementHtml(d, keyPrefix) {
  const key = `${keyPrefix}-${d.id}`;
  const open = isOpenDebt(d);
  return `<div class="cat-mini">
    <button type="button" class="cat-mini-main" data-action="detail" data-id="${escapeHtml(d.id)}"
      aria-label="Apri il dettaglio di ${escapeHtml(d.friendName)}">
      <span class="cat-mini-dot priority-${normalizePriority(d.priority)}" aria-hidden="true"></span>
      <span class="cat-mini-text"><strong>${escapeHtml(d.friendName)}</strong>
      <small>${d.direction === "owe" ? "Devo dare" : "Devo ricevere"}${open ? "" : " · saldato"}${d.description ? ` · ${escapeHtml(d.description)}` : ""}</small></span>
    </button>
    <button class="amount cat-mini-amount" type="button" data-reveal="${escapeHtml(key)}"
      aria-label="Mostra o nascondi l'importo di ${escapeHtml(d.friendName)}">${amountText(key, open ? remainingCentsOf(d) : d.amountCents)}</button>
  </div>`;
}

function renderCategoriesPanel() {
  if (!el.categoriesBody) return;
  const month = currentYearMonth();
  const monthName = new Intl.DateTimeFormat("it-IT", { month: "long" }).format(new Date());
  const editing = state.categories.custom.find((c) => c.id === state.editingCategoryId && !c.deleted);
  const insights = categoryInsights(state.debts, state.categories, month);
  // Conserva ciò che Kevin sta scrivendo (budget, nome categoria) tra un render e l'altro.
  const draftBudgets = {};
  el.categoriesBody.querySelectorAll("[data-budget-input]").forEach((input) => {
    draftBudgets[input.dataset.budgetInput] = input.value;
  });
  const draftName = el.categoriesBody.querySelector("#customCategoryName")?.value;
  const top = insights.top;
  el.categoriesBody.innerHTML = `
    <section class="cat-summary" aria-label="Riepilogo del mese">
      <p class="eyebrow">Questo mese · ${escapeHtml(monthName)}</p>
      <button class="amount cat-summary-total" type="button" data-reveal="cat-month-total"
        aria-label="Mostra o nascondi il totale del mese">${amountText("cat-month-total", insights.monthTotal)}</button>
      <p class="muted cat-summary-note">Quote e debiti creati in ${escapeHtml(monthName)}, tutte le categorie. Tocca l'importo per mostrarlo.</p>
      <div class="cat-summary-grid">
        <div><small>Più pesante</small><strong>${top ? `${escapeHtml(top.icon)} ${escapeHtml(top.name)}` : "—"}</strong></div>
        <div><small>Budget impostati</small><strong>${insights.budgetsSet}</strong></div>
        <div><small>Budget superati</small><strong class="${insights.budgetsOver ? "is-over-text" : ""}">${insights.budgetsOver}</strong></div>
      </div>
    </section>
    <form id="customCategoryForm" class="custom-category-form cat-create">
      <h3 class="stat-title">${editing ? "Rinomina categoria" : "➕ Aggiungi una categoria tua"}</h3>
      <label>Nome
        <input id="customCategoryName" type="text" maxlength="40" autocomplete="off" autocapitalize="words"
          placeholder="Per esempio: Palestra" value="${editing ? escapeHtml(editing.name) : ""}">
      </label>
      <fieldset><legend>Icona</legend>
        <div class="category-icon-choices">
          ${CATEGORY_ICONS.map((icon) => `<label><input type="radio" name="customCategoryIcon" value="${icon}"${(editing ? editing.icon : "⭐") === icon ? " checked" : ""}><span>${icon}</span></label>`).join("")}
        </div>
      </fieldset>
      <p id="customCategoryError" class="error" role="alert" hidden></p>
      <div class="export-actions">
        <button class="primary-button" type="submit">${editing ? "Salva nome" : "Aggiungi categoria"}</button>
        ${editing ? '<button class="ghost-button" type="button" data-category-edit-cancel>Annulla</button>' : ""}
      </div>
    </form>
    ${insights.cards.map((card) => {
      const key = `cat-${card.id}`;
      const budgetOpen = state.budgetEditingId === card.id;
      return `<article class="category-card${state.categoryFilter === card.id ? " is-active" : ""}">
        <button type="button" class="cat-card-head" data-category-detail="${escapeHtml(card.id)}"
          aria-label="Apri il dettaglio della categoria ${escapeHtml(card.name)}">
          <span class="cat-icon" aria-hidden="true">${escapeHtml(card.icon)}</span>
          <span class="cat-card-title"><strong>${escapeHtml(card.name)}</strong>
          <small>${card.openCount} ${card.openCount === 1 ? "movimento aperto" : "movimenti aperti"}${card.paidCount ? ` · ${card.paidCount} saldati` : ""}</small></span>
          <span class="cat-card-chevron" aria-hidden="true">›</span>
        </button>
        <div class="cat-stats">
          <div class="cat-stat">${restText(card, key)}</div>
          <div class="cat-stat"><small>Questo mese</small>
            <button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-month">${amountText(`${key}-month`, card.monthCents)}</button></div>
          <div class="cat-stat"><small>Budget</small><span class="cat-budget-state">${card.budgetCents
            ? (card.overBudget ? "Superato" : "Impostato") : "Nessuno"}</span></div>
        </div>
        ${budgetBarHtml(card, "budget")}
        ${card.recent.length ? `<div class="cat-recent">
          <p class="cat-recent-title">Ultimi movimenti</p>
          ${card.recent.map((d) => miniMovementHtml(d, "cat-mini")).join("")}
        </div>` : `<p class="cat-empty">Ancora niente in ${escapeHtml(card.name)}. Tocca <strong>+ Aggiungi</strong> e crea il primo movimento già in questa categoria.</p>`}
        <div class="cat-actions">
          <button type="button" class="ghost-button" data-category-view="${escapeHtml(card.id)}">Vedi movimenti</button>
          <button type="button" class="ghost-button" data-category-add="${escapeHtml(card.id)}">+ Aggiungi</button>
          <button type="button" class="ghost-button" data-category-budget-toggle="${escapeHtml(card.id)}"
            aria-expanded="${budgetOpen}">${card.budgetCents ? "Budget" : "Imposta budget"}</button>
        </div>
        ${budgetOpen ? budgetEditorHtml(card) : ""}
        ${card.isCustom ? `<div class="category-custom-actions">
          <button type="button" class="ghost-button" data-category-rename="${escapeHtml(card.id)}">Rinomina</button>
          <button type="button" class="danger-button" data-category-delete="${escapeHtml(card.id)}">Elimina categoria</button>
        </div>` : ""}
      </article>`;
    }).join("")}`;
  el.categoriesBody.querySelectorAll("[data-budget-input]").forEach((input) => {
    if (draftBudgets[input.dataset.budgetInput] !== undefined &&
        document.activeElement !== input) {
      const budget = state.categories.budgets[input.dataset.budgetInput];
      const saved = budget && !budget.deleted ? centsToInput(budget.amountCents) : "";
      if (draftBudgets[input.dataset.budgetInput] !== saved) input.value = draftBudgets[input.dataset.budgetInput];
    }
  });
  if (draftName) {
    const nameInput = el.categoriesBody.querySelector("#customCategoryName");
    if (nameInput && !editing) nameInput.value = draftName;
  }
  const form = el.categoriesBody.querySelector("#customCategoryForm");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = el.categoriesBody.querySelector("#customCategoryName").value.trim();
    const icon = el.categoriesBody.querySelector('input[name="customCategoryIcon"]:checked')?.value || "⭐";
    const error = el.categoriesBody.querySelector("#customCategoryError");
    if (!name) {
      error.textContent = "Scrivi il nome della categoria.";
      error.hidden = false;
      return;
    }
    const now = new Date().toISOString();
    mutateCategories(() => {
      if (state.editingCategoryId) {
        const cat = state.categories.custom.find((c) => c.id === state.editingCategoryId);
        if (cat) Object.assign(cat, { name, icon, updatedAt: now });
        state.editingCategoryId = null;
      } else {
        state.categories.custom.push({ id: `custom-${crypto.randomUUID()}`, name, icon, updatedAt: now, deleted: false });
      }
      state.categories.updatedAt = now;
    });
  });
}

function renderCategoryDetail() {
  if (!el.categoryDetailBody || !state.categoryDetailId) return;
  const month = currentYearMonth();
  const insights = categoryInsights(state.debts, state.categories, month);
  const card = insights.cards.find((c) => c.id === state.categoryDetailId);
  if (!card) { closeDialog(el.categoryDialog); return; }
  const draft = el.categoryDetailBody.querySelector("[data-budget-input]")?.value;
  const key = `catdetail-${card.id}`;
  const maxTrend = Math.max(0, ...card.trend.map((t) => t.cents));
  const trendLabel = (ym) => {
    const [y, m] = ym.split("-");
    return new Intl.DateTimeFormat("it-IT", { month: "short" }).format(new Date(Number(y), Number(m) - 1, 1));
  };
  el.categoryDetailBody.innerHTML = `
    <div class="cat-detail-head">
      <span class="cat-icon cat-icon-big" aria-hidden="true">${escapeHtml(card.icon)}</span>
      <div>
        <h3 class="detail-name">${escapeHtml(card.name)}</h3>
        <p class="muted">${card.openCount} aperti · ${card.paidCount} saldati</p>
      </div>
    </div>
    <div class="cat-stats">
      <div class="cat-stat">${restText(card, key)}</div>
      <div class="cat-stat"><small>Questo mese</small>
        <button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-month">${amountText(`${key}-month`, card.monthCents)}</button></div>
      <div class="cat-stat"><small>Budget</small><span class="cat-budget-state">${card.budgetCents
        ? (card.overBudget ? "Superato" : "Impostato") : "Nessuno"}</span></div>
    </div>
    ${budgetBarHtml(card, "budget-detail")}
    ${budgetEditorHtml(card)}
    <div class="cat-actions">
      <button type="button" class="primary-button" data-category-add="${escapeHtml(card.id)}">+ Aggiungi in ${escapeHtml(card.name)}</button>
      <button type="button" class="ghost-button" data-category-view="${escapeHtml(card.id)}">Vedi in Movimenti</button>
    </div>
    <h3 class="stat-title">Andamento ultimi mesi</h3>
    <div class="cat-trend">
      ${card.trend.map((t) => `
        <div class="cat-trend-col">
          <button class="amount cat-trend-amount" type="button" data-reveal="${escapeHtml(key)}-trend-${t.month}"
            aria-label="Mostra o nascondi il totale di ${escapeHtml(trendLabel(t.month))}">${amountText(`${key}-trend-${t.month}`, t.cents)}</button>
          <span class="cat-trend-track"><span class="cat-trend-fill" style="height:${maxTrend ? Math.max(4, Math.round(t.cents / maxTrend * 100)) : 0}%"></span></span>
          <small>${escapeHtml(trendLabel(t.month))}</small>
        </div>`).join("")}
    </div>
    <h3 class="stat-title">Per amico in questa categoria (resto aperto)</h3>
    ${card.friends.length ? card.friends.map((f) => `
      <div class="cat-friend">
        <strong>${escapeHtml(f.name)}</strong>
        <span class="cat-friend-sums">
          ${f.owe ? `<span><small>Devo dare</small><button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-friend-${escapeHtml(f.name.toLocaleLowerCase("it-IT"))}-owe">${amountText(`${key}-friend-${f.name.toLocaleLowerCase("it-IT")}-owe`, f.owe)}</button></span>` : ""}
          ${f.owed ? `<span><small>Devo ricevere</small><button class="amount inline-amount" type="button" data-reveal="${escapeHtml(key)}-friend-${escapeHtml(f.name.toLocaleLowerCase("it-IT"))}-owed">${amountText(`${key}-friend-${f.name.toLocaleLowerCase("it-IT")}-owed`, f.owed)}</button></span>` : ""}
        </span>
      </div>`).join("") : '<p class="muted">Nessun movimento aperto in questa categoria.</p>'}
    <h3 class="stat-title">Movimenti aperti</h3>
    ${card.open.length ? card.open.map((d) => miniMovementHtml(d, "cat-open")).join("")
      : `<p class="cat-empty">Niente di aperto in ${escapeHtml(card.name)}. Tocca <strong>+ Aggiungi</strong> per crearne uno già in questa categoria.</p>`}
    <h3 class="stat-title">Saldati</h3>
    ${card.paid.length ? card.paid.map((d) => miniMovementHtml(d, "cat-paid")).join("")
      : '<p class="muted">Nessun movimento saldato in questa categoria.</p>'}
    ${card.isCustom ? `<div class="category-custom-actions">
      <button type="button" class="ghost-button" data-category-rename="${escapeHtml(card.id)}">Rinomina</button>
      <button type="button" class="danger-button" data-category-delete="${escapeHtml(card.id)}">Elimina categoria</button>
    </div>` : ""}`;
  if (draft !== undefined) {
    const input = el.categoryDetailBody.querySelector("[data-budget-input]");
    if (input && document.activeElement !== input) {
      const saved = card.budgetCents ? centsToInput(card.budgetCents) : "";
      if (draft !== saved) input.value = draft;
    }
  }
}

function openCategoryDetail(catId) {
  state.categoryDetailId = catId;
  renderCategoryDetail();
  openSheet(el.categoryDialog);
}

function mutateCategories(mutator) {
  mutator();
  state.categories = normalizeCategories(state.categories);
  saveLocal(true);
  render();
  scheduleSync();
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

function showUndo(text, snapshot) {
  state.undoSnapshot = snapshot;
  el.undoText.textContent = text;
  el.undoToast.hidden = false;
  clearTimeout(state.undoTimer);
  state.undoTimer = setTimeout(() => {
    el.undoToast.hidden = true;
    state.undoSnapshot = null;
  }, 6000);
}
document.querySelector("#undoButton").addEventListener("click", () => {
  if (!state.undoSnapshot) return;
  const snapshot = state.undoSnapshot;
  state.undoSnapshot = null;
  el.undoToast.hidden = true;
  mutate(() => {
    if (Array.isArray(snapshot)) state.debts = snapshot;
    else { state.debts = snapshot.debts; state.categories = normalizeCategories(snapshot.categories); }
  });
  if (state.detailId) renderDetail();
});

function snapshotDebts() {
  return JSON.parse(JSON.stringify(state.debts));
}
function snapshotAll() {
  return JSON.parse(JSON.stringify({ debts: state.debts, categories: state.categories }));
}

function renderDetail() {
  const d = state.debts.find((x) => String(x.id) === String(state.detailId));
  if (!d) { closeDialog(el.detailDialog); return; }
  const priority = normalizePriority(d.priority);
  const paidCents = paidCentsOf(d);
  const remaining = remainingCentsOf(d);
  const key = `detail-${d.id}`;
  const payments = normalizePayments(d.payments);
  el.detailBody.innerHTML = `
    <div class="detail-head">
      <div>
        <p class="direction ${d.direction}">${d.direction === "owe" ? "Devo dare" : "Devo ricevere"}</p>
        <h3 class="detail-name">${escapeHtml(d.friendName)}</h3>
        <p class="priority-badge priority-${priority}"><span class="priority-dot" aria-hidden="true"></span>${PRIORITIES[priority].label} · ${PRIORITIES[priority].detail}</p>
      </div>
      <button class="amount debt-amount" type="button" data-reveal="${escapeHtml(key)}"
        aria-label="Mostra o nascondi l'importo">${amountText(key, isOpenDebt(d) ? remaining : d.amountCents)}</button>
    </div>
    <dl class="detail-facts">
      <div><dt>Motivo</dt><dd>${escapeHtml(d.description || "—")}</dd></div>
      <div><dt>Categoria</dt><dd>${escapeHtml(categoryOf(d, state.categories).icon)} ${escapeHtml(categoryOf(d, state.categories).name)}</dd></div>
      <div><dt>Creato il</dt><dd>${escapeHtml(formatDate(d.createdAt))}</dd></div>
      <div><dt>Totale</dt><dd>${amountText(key, d.amountCents)}</dd></div>
      <div><dt>Pagati</dt><dd>${amountText(key, paidCents)}</dd></div>
      <div><dt>Resto da saldare</dt><dd>${amountText(key, remaining)}</dd></div>
      ${d.paidAt ? `<div><dt>Saldato il</dt><dd>${escapeHtml(formatDate(d.paidAt))}</dd></div>` : ""}
    </dl>
    ${paidCents > 0 ? `<div class="progress-track" aria-hidden="true"><span class="progress-fill" style="width:${Math.round(Math.min(1, paidCents / d.amountCents) * 100)}%"></span></div>` : ""}
    <h3 class="stat-title">Pagamenti</h3>
    ${payments.length ? `<ul class="payment-list">${payments.map((pay) => `
      <li>
        <span>${escapeHtml(formatDate(pay.at))}</span>
        <span class="payment-amount">${amountText(key, pay.amountCents)}</span>
        <button class="danger-button payment-delete" type="button" data-delete-payment="${escapeHtml(pay.id)}" aria-label="Elimina questo pagamento">Elimina</button>
      </li>`).join("")}</ul>`
      : '<p class="muted">Nessun pagamento parziale finora.</p>'}
    <div class="detail-actions">
      ${isOpenDebt(d) ? `<button class="primary-button" type="button" data-detail-action="add-payment">Aggiungi pagamento</button>
      <button class="ghost-button" type="button" data-detail-action="reminder">Promemoria</button>` : ""}
      <button class="ghost-button" type="button" data-detail-action="toggle-paid">${isOpenDebt(d) ? "Segna pagato" : "Riapri"}</button>
      <button class="ghost-button" type="button" data-detail-action="edit">Modifica</button>
      <button class="danger-button" type="button" data-detail-action="delete">Elimina</button>
    </div>`;
}

function openDetail(debt) {
  state.detailId = debt.id;
  renderDetail();
  openSheet(el.detailDialog);
}

function openPaymentDialog(debt) {
  state.detailId = debt.id;
  el.paymentAmount.value = "";
  el.paymentDate.value = new Date().toISOString().slice(0, 10);
  el.paymentError.hidden = true;
  el.paymentHint.textContent = debt.direction === "owed"
    ? `${debt.friendName} ti ha dato una parte? Scrivi quanto: il resto si aggiorna da solo.`
    : `Hai dato una parte a ${debt.friendName}? Scrivi quanto: il resto si aggiorna da solo.`;
  openSheet(el.paymentDialog);
}

function togglePaid(debt) {
  const snapshot = snapshotDebts();
  const wasOpen = isOpenDebt(debt);
  mutate(() => {
    if (wasOpen) {
      debt.paidAt = new Date().toISOString();
    } else {
      debt.paidAt = null;
      // Riaprire un debito saldato con pagamenti parziali: tolgo l'ultimo
      // pagamento, altrimenti il resto resterebbe zero. Annulla ripristina.
      if (remainingCentsOf(debt) === 0 && normalizePayments(debt.payments).length) {
        debt.payments = normalizePayments(debt.payments).slice(0, -1);
      }
    }
    debt.updatedAt = new Date().toISOString();
  });
  showUndo(wasOpen ? `Saldato: ${debt.friendName}` : `Riaperrto: ${debt.friendName}`, snapshot);
  if (state.detailId && el.detailDialog.open) renderDetail();
}

function deleteDebt(debt) {
  const snapshot = snapshotDebts();
  mutate(() => { state.debts = state.debts.filter((d) => d.id !== debt.id); });
  showUndo(`Eliminato: ${debt.friendName}`, snapshot);
}

function openDebtDialog(debt = null, presetCategoryId = null) {
  state.editingId = debt ? debt.id : null;
  el.debtDialogTitle.textContent = debt ? "Modifica movimento" : "Nuovo movimento";
  el.friendName.value = debt ? debt.friendName : "";
  el.amount.value = debt ? centsToInput(debt.amountCents) : "";
  el.description.value = debt ? debt.description : "";
  document.querySelector(`input[name="direction"][value="${debt ? debt.direction : "owe"}"]`).checked = true;
  document.querySelector(`input[name="priority"][value="${debt ? normalizePriority(debt.priority) : "green"}"]`).checked = true;
  renderCategoryChips(debt ? categoryOf(debt, state.categories).id : (presetCategoryId || "altro"));
  el.deleteButton.hidden = !debt;
  el.formError.hidden = true;
  document.querySelector("#modeFieldset").hidden = Boolean(debt);
  document.querySelector('input[name="mode"][value="single"]').checked = true;
  syncMode();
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

function syncMode() {
  const split = document.querySelector('input[name="mode"]:checked')?.value === "split" &&
    !document.querySelector("#modeFieldset").hidden;
  document.querySelector("#splitWrap").hidden = !split;
  document.querySelector("#singleNameWrap").hidden = split;
  document.querySelector("#singleDirectionWrap").hidden = split;
  document.querySelector("#amountLabel").textContent = split ? "Importo totale (€)" : "Importo (€)";
  el.debtDialogTitle.textContent = state.editingId !== null
    ? "Modifica movimento" : (split ? "Dividi una spesa" : "Nuovo movimento");
}
document.querySelectorAll('input[name="mode"]').forEach((radio) => {
  radio.addEventListener("change", syncMode);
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
  const parsed = parseDataFile(JSON.parse(text || "[]"));
  return { sha: data.sha, debts: normalizeDebts(parsed.debts), categories: parsed.categories };
}

async function putRemote(owner, repo, token, debts, sha, categories) {
  const body = {
    message: "Aggiorna i dati di debiti",
    content: encodeBase64Utf8(JSON.stringify(
      { version: 2, debts, categories: normalizeCategories(categories) }, null, 2) + "\n")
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
    const sha = await putRemote(owner, repo, token, state.debts, null, state.categories);
    if (sha) localStorage.setItem(KEYS.sha, sha);
  } else {
    const merged = mergeDebts(state.debts, remote.debts);
    const mergedCategories = mergeCategories(state.categories, remote.categories);
    const changed = JSON.stringify(merged) !== JSON.stringify(remote.debts) ||
      JSON.stringify(mergedCategories) !== JSON.stringify(normalizeCategories(remote.categories));
    state.debts = merged;
    state.categories = mergedCategories;
    localStorage.setItem(KEYS.sha, remote.sha);
    if (changed || isPending()) {
      const sha = await putRemote(owner, repo, token, state.debts, remote.sha, state.categories);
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
      const newSha = await putRemote(owner, repo, token, state.debts, sha, state.categories);
      if (newSha) localStorage.setItem(KEYS.sha, newSha);
    } catch (error) {
      if (error.status !== 409 && error.status !== 422) throw error;
      // Conflitto: ricarica la versione remota, uniscila alla locale e riprova una volta.
      const remote = await fetchRemote(owner, repo, token);
      if (remote) {
        state.debts = mergeDebts(state.debts, remote.debts);
        state.categories = mergeCategories(state.categories, remote.categories);
        const newSha = await putRemote(owner, repo, token, state.debts, remote.sha, state.categories);
        if (newSha) localStorage.setItem(KEYS.sha, newSha);
      } else {
        const newSha = await putRemote(owner, repo, token, state.debts, null, state.categories);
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
  const clearCategory = event.target.closest("[data-clear-category-filter]");
  if (clearCategory) { state.categoryFilter = null; render(); return; }
  const budgetSave = event.target.closest("[data-budget-save]");
  if (budgetSave) {
    const catId = budgetSave.dataset.budgetSave;
    const scope = budgetSave.closest("[data-budget-scope]") || el.categoriesBody;
    const input = scope.querySelector(`[data-budget-input="${CSS.escape(catId)}"]`);
    const raw = input.value.trim();
    const now = new Date().toISOString();
    if (!raw) {
      state.budgetEditingId = null;
      mutateCategories(() => {
        state.categories.budgets[catId] = { amountCents: 0, deleted: true, updatedAt: now };
        state.categories.updatedAt = now;
      });
      return;
    }
    const cents = parseAmountToCents(raw);
    if (cents === null) { input.focus(); input.select(); return; }
    state.budgetEditingId = null;
    mutateCategories(() => {
      state.categories.budgets[catId] = { amountCents: cents, updatedAt: now };
      state.categories.updatedAt = now;
    });
    return;
  }
  const categoryDetailButton = event.target.closest("[data-category-detail]");
  if (categoryDetailButton) { openCategoryDetail(categoryDetailButton.dataset.categoryDetail); return; }
  const categoryViewButton = event.target.closest("[data-category-view]");
  if (categoryViewButton) {
    state.categoryFilter = categoryViewButton.dataset.categoryView;
    state.filter = "open";
    if (el.categoryDialog.open) closeDialog(el.categoryDialog);
    if (el.controlDialog.open) closeDialog(el.controlDialog);
    render();
    switchView("home");
    return;
  }
  const categoryAddButton = event.target.closest("[data-category-add]");
  if (categoryAddButton) {
    if (el.categoryDialog.open) closeDialog(el.categoryDialog);
    openDebtDialog(null, categoryAddButton.dataset.categoryAdd);
    return;
  }
  const budgetToggle = event.target.closest("[data-category-budget-toggle]");
  if (budgetToggle) {
    const catId = budgetToggle.dataset.categoryBudgetToggle;
    state.budgetEditingId = state.budgetEditingId === catId ? null : catId;
    render();
    if (state.budgetEditingId) {
      el.categoriesBody.querySelector(`[data-budget-input="${CSS.escape(catId)}"]`)?.focus();
    }
    return;
  }
  const renameCategory = event.target.closest("[data-category-rename]");
  if (renameCategory) {
    state.editingCategoryId = renameCategory.dataset.categoryRename;
    if (el.categoryDialog.open) closeDialog(el.categoryDialog);
    switchView("categories");
    render();
    el.categoriesBody.querySelector("#customCategoryName")?.focus();
    return;
  }
  const cancelCategoryEdit = event.target.closest("[data-category-edit-cancel]");
  if (cancelCategoryEdit) { state.editingCategoryId = null; render(); return; }
  const deleteCategory = event.target.closest("[data-category-delete]");
  if (deleteCategory) {
    const catId = deleteCategory.dataset.categoryDelete;
    const cat = state.categories.custom.find((c) => c.id === catId);
    const snapshot = snapshotAll();
    const now = new Date().toISOString();
    mutate(() => {
      if (cat) Object.assign(cat, { deleted: true, updatedAt: now });
      delete state.categories.budgets[catId];
      state.categories.updatedAt = now;
      for (const d of state.debts) {
        if (String(d.category || "altro") === catId) {
          d.category = "altro";
          d.updatedAt = now;
        }
      }
      if (state.categoryFilter === catId) state.categoryFilter = null;
      if (state.categoryDetailId === catId) state.categoryDetailId = null;
      state.categories = normalizeCategories(state.categories);
    });
    if (el.categoryDialog.open) closeDialog(el.categoryDialog);
    showUndo(`Categoria eliminata: ${cat ? cat.name : ""} (i debiti passano ad Altro)`, snapshot);
    return;
  }
  const categoryFilterButton = event.target.closest("[data-category-filter]");
  if (categoryFilterButton) {
    const key = categoryFilterButton.dataset.categoryFilter;
    state.categoryFilter = state.categoryFilter === key ? null : key;
    render();
    if (state.categoryFilter) { if (el.controlDialog.open) closeDialog(el.controlDialog); switchView("home"); }
    return;
  }
  const priorityPill = event.target.closest("[data-priority-filter]");
  if (priorityPill) {
    const key = priorityPill.dataset.priorityFilter;
    state.priorityFilter = state.priorityFilter === key ? null : key;
    if (state.priorityFilter && state.filter === "paid") state.filter = "open";
    render();
    if (state.priorityFilter) { if (el.controlDialog.open) closeDialog(el.controlDialog); switchView("home"); }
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
    if (actionButton.dataset.action === "detail") openDetail(debt);
    if (actionButton.dataset.action === "reminder" && isOpenDebt(debt)) shareReminder(debt, actionButton);
    if (actionButton.dataset.action === "toggle-paid") togglePaid(debt);
    if (actionButton.dataset.action === "delete") deleteDebt(debt);
    return;
  }
  const card = event.target.closest("[data-card-id]");
  if (card && !event.target.closest("button")) {
    const debt = state.debts.find((d) => String(d.id) === card.dataset.cardId);
    if (debt) openDetail(debt);
  }
});

/* Dettaglio: azioni e pagamenti */
el.detailBody.addEventListener("click", (event) => {
  const debt = state.debts.find((d) => String(d.id) === String(state.detailId));
  if (!debt) return;
  const deletePayment = event.target.closest("[data-delete-payment]");
  if (deletePayment) {
    const snapshot = snapshotDebts();
    mutate(() => {
      debt.payments = normalizePayments(debt.payments)
        .filter((pay) => String(pay.id) !== deletePayment.dataset.deletePayment);
      if (remainingCentsOf(debt) > 0) debt.paidAt = null;
      debt.updatedAt = new Date().toISOString();
    });
    showUndo("Pagamento eliminato", snapshot);
    renderDetail();
    return;
  }
  const button = event.target.closest("[data-detail-action]");
  if (!button) return;
  const action = button.dataset.detailAction;
  if (action === "add-payment") openPaymentDialog(debt);
  if (action === "reminder") shareReminder(debt, button);
  if (action === "toggle-paid") togglePaid(debt);
  if (action === "edit") { closeDialog(el.detailDialog); openDebtDialog(debt); }
  if (action === "delete") { closeDialog(el.detailDialog); deleteDebt(debt); }
});

el.paymentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const debt = state.debts.find((d) => String(d.id) === String(state.detailId));
  if (!debt) return;
  const amountCents = parseAmountToCents(el.paymentAmount.value);
  const remaining = remainingCentsOf(debt);
  if (amountCents === null) {
    el.paymentError.textContent = "Inserisci un importo valido, per esempio 20,00.";
    el.paymentError.hidden = false;
    return;
  }
  if (amountCents > remaining) {
    el.paymentError.textContent = `È più del resto da saldare (${formatEuro(remaining)}). Controlla l'importo.`;
    el.paymentError.hidden = false;
    return;
  }
  const dateValue = el.paymentDate.value;
  const at = dateValue ? new Date(`${dateValue}T12:00:00`).toISOString() : new Date().toISOString();
  const snapshot = snapshotDebts();
  let settled = false;
  mutate(() => {
    debt.payments = [...normalizePayments(debt.payments),
      { id: crypto.randomUUID(), amountCents, at }];
    if (remainingCentsOf(debt) === 0) {
      debt.paidAt = at;
      settled = true;
    }
    debt.updatedAt = new Date().toISOString();
  });
  closeDialog(el.paymentDialog);
  showUndo(settled ? `Saldato del tutto: ${debt.friendName}` : `Pagamento registrato: ${debt.friendName}`, snapshot);
  if (el.detailDialog.open) renderDetail();
});

/* Ricerca discreta in home */
el.searchToggle.addEventListener("click", () => {
  const willOpen = el.searchRow.hidden;
  el.searchRow.hidden = !willOpen;
  el.searchToggle.setAttribute("aria-expanded", String(willOpen));
  if (willOpen) el.searchInput.focus();
  else { state.query = ""; el.searchInput.value = ""; render(); }
});
el.searchInput.addEventListener("input", () => {
  state.query = el.searchInput.value;
  render();
});
document.querySelector("#searchClear").addEventListener("click", () => {
  state.query = "";
  el.searchInput.value = "";
  el.searchRow.hidden = true;
  el.searchToggle.setAttribute("aria-expanded", "false");
  render();
});

/* Esporta riepilogo */
document.querySelector("#exportShare").addEventListener("click", async (event) => {
  const text = buildExportText(document.querySelector("#exportIncludePaid").checked);
  const status = document.querySelector("#exportStatus");
  if (navigator.share && (!navigator.canShare || navigator.canShare({ text }))) {
    try {
      await navigator.share({ title: "debiti — riepilogo", text });
      status.textContent = "Riepilogo condiviso.";
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }
  try {
    await copyText(text);
    status.textContent = "Riepilogo copiato: incollalo dove vuoi.";
  } catch {
    status.textContent = "Copia non riuscita: usa Scarica file.";
  }
});
document.querySelector("#exportDownload").addEventListener("click", () => {
  const text = buildExportText(document.querySelector("#exportIncludePaid").checked);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "debiti-riepilogo.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  document.querySelector("#exportStatus").textContent = "File scaricato: debiti-riepilogo.txt";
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
  const amountCents = parseAmountToCents(el.amount.value);
  const priority = normalizePriority(document.querySelector('input[name="priority"]:checked')?.value);
  const category = document.querySelector('input[name="category"]:checked')?.value || "altro";
  const description = el.description.value.trim();
  const split = state.editingId === null &&
    document.querySelector('input[name="mode"]:checked')?.value === "split";
  const now = new Date().toISOString();
  if (split) {
    const names = document.querySelector("#splitNames").value
      .split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean);
    const direction = document.querySelector('input[name="splitDirection"]:checked').value;
    if (names.length < 2 || amountCents === null) {
      el.formError.textContent = "Scrivi almeno due amici (uno per riga) e l'importo totale valido, per esempio 60,00.";
      el.formError.hidden = false;
      return;
    }
    const shares = splitCents(amountCents, names.length);
    mutate(() => {
      const created = names.map((friendName, i) => ({
        id: crypto.randomUUID(), friendName, direction, amountCents: shares[i],
        description, priority, category, createdAt: now, updatedAt: now, paidAt: null, payments: []
      }));
      state.debts = [...created, ...state.debts];
    });
    closeDialog(el.debtDialog);
    return;
  }
  const friendName = el.friendName.value.trim();
  const direction = document.querySelector('input[name="direction"]:checked').value;
  if (!friendName || amountCents === null) {
    el.formError.textContent = "Inserisci il nome dell'amico e un importo valido, per esempio 12,50.";
    el.formError.hidden = false;
    return;
  }
  if (state.editingId !== null) {
    const existing = state.debts.find((d) => d.id === state.editingId);
    if (existing && amountCents < paidCentsOf(existing)) {
      el.formError.textContent = `L'importo non può essere meno dei pagamenti già registrati (${formatEuro(paidCentsOf(existing))}).`;
      el.formError.hidden = false;
      return;
    }
  }
  mutate(() => {
    if (state.editingId !== null) {
      const debt = state.debts.find((d) => d.id === state.editingId);
      if (debt) {
        Object.assign(debt, { friendName, direction, amountCents, description, priority, category, updatedAt: now });
        if (remainingCentsOf(debt) === 0 && paidCentsOf(debt) > 0 && !debt.paidAt) debt.paidAt = now;
        if (remainingCentsOf(debt) > 0) debt.paidAt = null;
      }
    } else {
      state.debts.unshift({
        id: crypto.randomUUID(), friendName, direction, amountCents, description, priority, category,
        createdAt: now, updatedAt: now, paidAt: null, payments: []
      });
    }
  });
  closeDialog(el.debtDialog);
});

el.deleteButton.addEventListener("click", () => {
  const debt = state.debts.find((d) => d.id === state.editingId);
  if (debt) {
    closeDialog(el.debtDialog);
    deleteDebt(debt);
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

/* ---------- Navigazione a pillola (v16) ---------- */
function switchView(name) {
  state.view = name;
  const views = { home: "#viewHome", stats: "#viewStats", categories: "#viewCategories" };
  for (const [key, sel] of Object.entries(views)) {
    const node = document.querySelector(sel);
    if (!node) continue;
    const active = key === name;
    node.hidden = !active;
    node.classList.toggle("is-active", active);
  }
  document.querySelectorAll(".nav-item[data-view]").forEach((item) => {
    const active = item.dataset.view === name;
    item.classList.toggle("is-active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  if (name === "stats") renderStats();
  if (name === "categories") renderCategoriesPanel();
  window.scrollTo({ top: 0, behavior: "auto" });
}
document.querySelectorAll(".nav-item[data-view]").forEach((item) => {
  if (item.dataset.view === "settings") return; // apre il pannello, gestito sotto
  item.addEventListener("click", () => switchView(item.dataset.view));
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
    meta.content = dark ? "#050403" : "#f7f1e3";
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
