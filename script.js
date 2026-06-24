/* =====================================================================
   PERSONAL FINANCE ASSISTANT — script.js
   Plain JS, no frameworks (Chart.js is the only external lib, via CDN).
   All data lives in localStorage. Change CURRENCY below to switch symbols.
===================================================================== */

const CURRENCY = "₹";
const STORAGE_KEY = "expenseTrackerData";

const BUILTIN_CATEGORIES = [
  { id: "food", name: "Food", emoji: "🍔", color: "#5b5bf6" },
  { id: "travel", name: "Travel", emoji: "🚗", color: "#22c1c3" },
  { id: "rent", name: "Rent", emoji: "🏠", color: "#f59e0b" },
  { id: "shopping", name: "Shopping", emoji: "🛍️", color: "#ec4899" },
  { id: "bills", name: "Bills", emoji: "💡", color: "#3b82f6" },
  { id: "health", name: "Health", emoji: "💊", color: "#ef4444" },
  { id: "fun", name: "Fun", emoji: "🎬", color: "#8b5cf6" },
  { id: "other", name: "Other", emoji: "📦", color: "#6b7090" },
];

const CUSTOM_CATEGORY_COLORS = ["#ff3b3b", "#22c1c3", "#f59e0b", "#8b5cf6", "#3b82f6", "#ec4899"];

/* ---------------------------------------------------------------------
   DATA LAYER — everything reads/writes through here
--------------------------------------------------------------------- */

function defaultData() {
  return {
    months: {},
    currentMonth: null,
    customCategories: [],
    recentCategories: [],
    dailyBudget: 0,
    savings: { target: 0, entries: [] },
    settings: {
      reminderEnabled: false,
      reminderTime: "20:00",
      lastReminderDate: null,
      overspendWarningsEnabled: true,
      lastOverspendWarningDate: null,
    },
  };
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return defaultData();
  try {
    const parsed = JSON.parse(raw);
    return {
      ...defaultData(),
      ...parsed,
      savings: { ...defaultData().savings, ...parsed.savings },
      settings: { ...defaultData().settings, ...parsed.settings },
    };
  } catch (e) {
    return defaultData();
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getPreviousMonthKey(key) {
  const [y, m] = key.split("-").map(Number);
  return getMonthKey(new Date(y, m - 2, 1));
}

function getDaysInMonth(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

function getMonthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function sumExpenses(expenses) {
  return expenses.reduce((sum, e) => sum + e.amount, 0);
}

function getSortedMonthKeys() {
  return Object.keys(state.months).sort();
}

// Detects month change and rolls the leftover balance forward automatically.
// Salary itself is never auto-filled — the user enters it fresh every month.
function ensureCurrentMonth() {
  const key = getMonthKey(new Date());
  if (state.months[key]) {
    state.currentMonth = key;
    return;
  }
  const prevKey = state.currentMonth;
  const prev = prevKey ? state.months[prevKey] : null;
  const prevRemaining = prev ? prev.salary + prev.carryForward - sumExpenses(prev.expenses) : 0;

  state.months[key] = {
    salary: 0,
    carryForward: prev ? prevRemaining : 0,
    expenses: [],
  };
  state.currentMonth = key;
  saveData();
}

function getCurrentMonthData() {
  return state.months[state.currentMonth];
}

function trackRecentCategory(id) {
  state.recentCategories = [id, ...state.recentCategories.filter((c) => c !== id)].slice(0, 4);
  saveData();
}

function getAllCategories() {
  return [...BUILTIN_CATEGORIES, ...state.customCategories];
}

function categoryById(id) {
  return getAllCategories().find((c) => c.id === id) || { name: "Other", emoji: "📦", color: "#6b7090" };
}

function getSavingsTotal() {
  return state.savings.entries.reduce((sum, e) => sum + e.amount, 0);
}

/* ---------------------------------------------------------------------
   FORMATTING HELPERS
--------------------------------------------------------------------- */

function formatMoney(value) {
  const rounded = Math.round(value * 100) / 100;
  return `${CURRENCY}${rounded.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function formatDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Animated count-up for headline numbers.
function animateNumber(el, toValue) {
  const fromValue = parseFloat(el.dataset.rawValue || "0");
  const duration = 500;
  const start = performance.now();

  function tick(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = fromValue + (toValue - fromValue) * eased;
    el.textContent = formatMoney(current);
    if (progress < 1) requestAnimationFrame(tick);
    else el.dataset.rawValue = toValue;
  }
  requestAnimationFrame(tick);
}

/* ---------------------------------------------------------------------
   STATUS ENGINE — Home screen pace/overspend tracking (current month only)
--------------------------------------------------------------------- */

function computeStatus() {
  const month = getCurrentMonthData();
  const totalSpent = sumExpenses(month.expenses);
  const remaining = month.salary + month.carryForward - totalSpent;

  const now = new Date();
  const daysInMonth = getDaysInMonth(state.currentMonth);
  const daysPassed = now.getDate();
  const daysLeft = Math.max(0, daysInMonth - daysPassed);
  const avgDailySpend = daysPassed > 0 ? totalSpent / daysPassed : 0;
  const budget = state.dailyBudget;

  let message;
  if (!budget) {
    message = "Set a daily budget to track your pace";
  } else if (avgDailySpend > budget * 1.1) {
    message = "Spending faster than your daily budget";
  } else if (avgDailySpend < budget * 0.9) {
    message = "Comfortably under your daily budget";
  } else {
    message = "Right on pace with your daily budget";
  }

  let overspendWarningDays = null;
  if (remaining <= 0 && totalSpent > 0) {
    overspendWarningDays = 0;
  } else if (avgDailySpend > 0) {
    const daysUntilZero = remaining / avgDailySpend;
    if (daysUntilZero < daysLeft) overspendWarningDays = Math.max(1, Math.round(daysUntilZero));
  }

  return { totalSpent, remaining, avgDailySpend, daysLeft, daysPassed, daysInMonth, budget, message, overspendWarningDays };
}

// Stats for ANY month — powers the History tab's month browser.
function computeMonthStats(monthKey) {
  const month = state.months[monthKey];
  const totalSpent = sumExpenses(month.expenses);
  const remaining = month.salary + month.carryForward - totalSpent;
  const daysInMonth = getDaysInMonth(monthKey);

  const categoryTotals = {};
  month.expenses.forEach((e) => {
    categoryTotals[e.category] = (categoryTotals[e.category] || 0) + e.amount;
  });

  let topCategoryId = null;
  let topCategoryAmount = 0;
  Object.entries(categoryTotals).forEach(([id, amt]) => {
    if (amt > topCategoryAmount) {
      topCategoryAmount = amt;
      topCategoryId = id;
    }
  });

  const dailyTotals = new Array(daysInMonth).fill(0);
  month.expenses.forEach((e) => {
    const day = Number(e.date.split("-")[2]);
    if (day >= 1 && day <= daysInMonth) dailyTotals[day - 1] += e.amount;
  });

  const prevMonth = state.months[getPreviousMonthKey(monthKey)];
  const prevTotal = prevMonth ? sumExpenses(prevMonth.expenses) : null;

  return { month, totalSpent, remaining, daysInMonth, categoryTotals, topCategoryId, topCategoryAmount, dailyTotals, prevTotal };
}

/* ---------------------------------------------------------------------
   STATE & INITIAL RENDER
--------------------------------------------------------------------- */

let state = loadData();
let selectedCategory = BUILTIN_CATEGORIES[0].id;
let historyMonthKey = null;

ensureCurrentMonth();

/* ---------------------------------------------------------------------
   NAVIGATION
--------------------------------------------------------------------- */

const screens = {
  home: document.getElementById("screen-home"),
  add: document.getElementById("screen-add"),
  history: document.getElementById("screen-history"),
  savings: document.getElementById("screen-savings"),
  settings: document.getElementById("screen-settings"),
};
const navButtons = document.querySelectorAll(".nav-btn");

function switchTab(tab) {
  Object.entries(screens).forEach(([name, el]) => el.classList.toggle("active", name === tab));
  navButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.nav === tab));
  if (tab === "home") renderHome();
  if (tab === "add") renderAddScreen();
  if (tab === "history") { historyMonthKey = state.currentMonth; renderHistory(); }
  if (tab === "savings") renderSavings();
  if (tab === "settings") renderSettings();
}

document.querySelectorAll("[data-nav]").forEach((el) => {
  el.addEventListener("click", () => switchTab(el.dataset.nav));
});

/* ---------------------------------------------------------------------
   TOAST
--------------------------------------------------------------------- */

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2000);
}

/* ---------------------------------------------------------------------
   GENERIC NUMERIC MODAL (salary / daily budget / savings goal / savings entry)
--------------------------------------------------------------------- */

const modalOverlay = document.getElementById("modalOverlay");
const modalTitle = document.getElementById("modalTitle");
const modalInput = document.getElementById("modalInput");
let modalOnConfirm = null;

function openModal(title, currentValue, onConfirm) {
  modalTitle.textContent = title;
  modalInput.value = currentValue || "";
  modalOnConfirm = onConfirm;
  modalOverlay.classList.remove("hidden");
  setTimeout(() => modalInput.focus(), 50);
}

function closeModal() {
  modalOverlay.classList.add("hidden");
  modalOnConfirm = null;
}

document.getElementById("modalCancel").addEventListener("click", closeModal);
modalOverlay.addEventListener("click", (e) => { if (e.target === modalOverlay) closeModal(); });
document.getElementById("modalConfirm").addEventListener("click", () => {
  const value = parseFloat(modalInput.value);
  if (isNaN(value) || value < 0) {
    showToast("Please enter a valid amount");
    return;
  }
  if (modalOnConfirm) modalOnConfirm(value);
  closeModal();
});

document.getElementById("editSalaryBtn").addEventListener("click", () => {
  const month = getCurrentMonthData();
  openModal("Set Monthly Salary", month.salary, (value) => {
    month.salary = value;
    saveData();
    renderHome();
    showToast("Salary updated");
  });
});

document.getElementById("editBudgetBtn").addEventListener("click", () => {
  openModal("Set Daily Budget", state.dailyBudget, (value) => {
    state.dailyBudget = value;
    saveData();
    renderHome();
    showToast("Daily budget updated");
  });
});

document.getElementById("editSavingsTargetBtn").addEventListener("click", () => {
  openModal("Set Savings Goal", state.savings.target, (value) => {
    state.savings.target = value;
    saveData();
    renderSavings();
    showToast("Savings goal updated");
  });
});

document.getElementById("addSavingsBtn").addEventListener("click", () => {
  openModal("Add to Savings", "", (value) => {
    if (value <= 0) { showToast("Enter an amount greater than 0"); return; }
    state.savings.entries.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      amount: value,
      date: formatDateKey(new Date()),
      timestamp: Date.now(),
    });
    saveData();
    renderSavings();
    showToast("Added to savings 🎉");
  });
});

/* ---------------------------------------------------------------------
   ADD-CATEGORY MODAL
--------------------------------------------------------------------- */

const categoryModalOverlay = document.getElementById("categoryModalOverlay");
const categoryNameInput = document.getElementById("categoryNameInput");
const categoryEmojiInput = document.getElementById("categoryEmojiInput");

function openCategoryModal() {
  categoryNameInput.value = "";
  categoryEmojiInput.value = "";
  categoryModalOverlay.classList.remove("hidden");
  setTimeout(() => categoryNameInput.focus(), 50);
}
function closeCategoryModal() { categoryModalOverlay.classList.add("hidden"); }

document.getElementById("addCategoryBtn").addEventListener("click", openCategoryModal);
document.getElementById("categoryModalCancel").addEventListener("click", closeCategoryModal);
categoryModalOverlay.addEventListener("click", (e) => { if (e.target === categoryModalOverlay) closeCategoryModal(); });

document.getElementById("categoryModalConfirm").addEventListener("click", () => {
  const name = categoryNameInput.value.trim();
  if (!name) { showToast("Enter a category name"); return; }
  const emoji = categoryEmojiInput.value.trim() || "📌";
  const id = "custom-" + Date.now().toString(36);
  const color = CUSTOM_CATEGORY_COLORS[state.customCategories.length % CUSTOM_CATEGORY_COLORS.length];
  state.customCategories.push({ id, name, emoji, color });
  saveData();
  selectedCategory = id;
  closeCategoryModal();
  renderAddScreen();
  renderSettings();
  showToast("Category added");
});

function deleteCustomCategory(id) {
  if (!confirm("Delete this category?")) return;
  state.customCategories = state.customCategories.filter((c) => c.id !== id);
  state.recentCategories = state.recentCategories.filter((c) => c !== id);
  if (selectedCategory === id) selectedCategory = BUILTIN_CATEGORIES[0].id;
  saveData();
  renderSettings();
  renderAddScreen();
  showToast("Category deleted");
}

/* ---------------------------------------------------------------------
   RENDER: HOME SCREEN
--------------------------------------------------------------------- */

function renderHome() {
  document.getElementById("monthTitle").textContent = getMonthLabel(state.currentMonth);

  const month = getCurrentMonthData();
  const status = computeStatus();

  animateNumber(document.getElementById("remainingBalance"), status.remaining);
  document.getElementById("salaryDisplay").textContent = formatMoney(month.salary);
  document.getElementById("totalExpenseDisplay").textContent = formatMoney(status.totalSpent);

  const carryCard = document.getElementById("carryForwardCard");
  if (month.carryForward !== 0) {
    carryCard.classList.remove("hidden");
    document.getElementById("carryForwardDisplay").textContent = formatMoney(month.carryForward);
    document.getElementById("carryForwardDisplay").style.color = month.carryForward < 0 ? "var(--red)" : "var(--green)";
  } else {
    carryCard.classList.add("hidden");
  }

  document.getElementById("dailyBudgetAmount").textContent = `${formatMoney(status.budget)} / day`;
  document.getElementById("avgDailySpend").textContent = formatMoney(status.avgDailySpend);
  document.getElementById("statusText").textContent = status.message;

  const warningEl = document.getElementById("overspendWarning");
  if (status.overspendWarningDays !== null) {
    warningEl.classList.remove("hidden");
    warningEl.textContent = status.overspendWarningDays === 0
      ? "⚠️ You have already used up this month's balance"
      : `⚠️ You may run out of balance in ${status.overspendWarningDays} day${status.overspendWarningDays === 1 ? "" : "s"}`;
  } else {
    warningEl.classList.add("hidden");
  }

  const recent = [...month.expenses].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  renderExpenseList(document.getElementById("recentExpenseList"), recent, document.getElementById("noExpensesMsg"), true);

  maybeShowNotifBanner();
}

function renderExpenseList(listEl, expenses, emptyMsgEl, deletable) {
  listEl.innerHTML = "";
  if (expenses.length === 0) {
    emptyMsgEl.classList.remove("hidden");
    return;
  }
  emptyMsgEl.classList.add("hidden");
  expenses.forEach((exp) => listEl.appendChild(buildExpenseRow(exp, deletable)));
}

function buildExpenseRow(exp, deletable) {
  const cat = categoryById(exp.category);
  const li = document.createElement("li");
  li.className = "expense-item";
  li.innerHTML = `
    <div class="expense-icon">${cat.emoji}</div>
    <div class="expense-info">
      <p class="cat-name">${cat.name}</p>
      <p class="note-date">${exp.note ? escapeHtml(exp.note) + " · " : ""}${exp.date}</p>
    </div>
    <div class="expense-amount">-${formatMoney(exp.amount)}</div>
    ${deletable ? '<button class="expense-delete" aria-label="Delete">✕</button>' : ""}
  `;
  if (deletable) li.querySelector(".expense-delete").addEventListener("click", () => deleteExpense(exp.id, exp.date));
  return li;
}

function deleteExpense(id, dateStr) {
  if (!confirm("Delete this expense?")) return;
  const monthKey = dateStr.slice(0, 7);
  const month = state.months[monthKey];
  if (!month) return;
  month.expenses = month.expenses.filter((e) => e.id !== id);
  saveData();
  renderHome();
  if (historyMonthKey) renderHistory();
  showToast("Expense deleted");
}

/* ---------------------------------------------------------------------
   RENDER: ADD EXPENSE SCREEN
--------------------------------------------------------------------- */

function buildCategoryGrid() {
  const grid = document.getElementById("categoryGrid");
  grid.innerHTML = "";
  getAllCategories().forEach((cat) => {
    const btn = document.createElement("button");
    btn.className = "category-btn";
    btn.dataset.id = cat.id;
    btn.innerHTML = `<span class="emoji">${cat.emoji}</span><span class="name">${cat.name}</span>`;
    btn.addEventListener("click", () => selectCategory(cat.id));
    grid.appendChild(btn);
  });
  const addTile = document.createElement("button");
  addTile.className = "category-btn category-btn-add";
  addTile.innerHTML = `<span class="emoji">＋</span><span class="name">Add</span>`;
  addTile.addEventListener("click", openCategoryModal);
  grid.appendChild(addTile);
}

function selectCategory(id) {
  selectedCategory = id;
  document.querySelectorAll(".category-btn").forEach((b) => b.classList.toggle("selected", b.dataset.id === id));
}

function renderAddScreen() {
  buildCategoryGrid();
  selectCategory(selectedCategory);
  renderRecentCategoryChips();

  const dateInput = document.getElementById("expenseDateInput");
  const todayStr = formatDateKey(new Date());
  const [y, m] = state.currentMonth.split("-").map(Number);
  dateInput.min = `${y}-${String(m).padStart(2, "0")}-01`;
  dateInput.max = todayStr;
  if (!dateInput.value) dateInput.value = todayStr;
}

function renderRecentCategoryChips() {
  const row = document.getElementById("recentCatRow");
  const chips = document.getElementById("recentCatChips");
  chips.innerHTML = "";

  if (state.recentCategories.length === 0) {
    row.classList.add("hidden");
    return;
  }
  row.classList.remove("hidden");
  state.recentCategories.forEach((id) => {
    const cat = categoryById(id);
    const chip = document.createElement("button");
    chip.className = "chip";
    chip.textContent = `${cat.emoji} ${cat.name}`;
    chip.addEventListener("click", () => selectCategory(id));
    chips.appendChild(chip);
  });
}

document.getElementById("addExpenseBtn").addEventListener("click", () => {
  const amountInput = document.getElementById("amountInput");
  const noteInput = document.getElementById("noteInput");
  const dateInput = document.getElementById("expenseDateInput");
  const amount = parseFloat(amountInput.value);

  if (isNaN(amount) || amount <= 0) {
    showToast("Enter a valid amount");
    amountInput.focus();
    return;
  }

  const dateStr = dateInput.value || formatDateKey(new Date());
  const monthKey = dateStr.slice(0, 7);
  const targetMonth = state.months[monthKey] || getCurrentMonthData();

  targetMonth.expenses.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    amount,
    category: selectedCategory,
    note: noteInput.value.trim(),
    date: dateStr,
    timestamp: Date.now(),
  });

  trackRecentCategory(selectedCategory);
  state.settings.lastReminderDate = formatDateKey(new Date());
  saveData();

  amountInput.value = "";
  noteInput.value = "";
  dateInput.value = formatDateKey(new Date());

  renderAddScreen();
  showToast("Expense added ✅");
});

/* ---------------------------------------------------------------------
   RENDER: HISTORY SCREEN (month-wise browser)
--------------------------------------------------------------------- */

document.getElementById("prevMonthBtn").addEventListener("click", () => {
  const keys = getSortedMonthKeys();
  const idx = keys.indexOf(historyMonthKey);
  if (idx > 0) { historyMonthKey = keys[idx - 1]; renderHistory(); }
});
document.getElementById("nextMonthBtn").addEventListener("click", () => {
  const keys = getSortedMonthKeys();
  const idx = keys.indexOf(historyMonthKey);
  if (idx >= 0 && idx < keys.length - 1) { historyMonthKey = keys[idx + 1]; renderHistory(); }
});

function renderHistory() {
  const keys = getSortedMonthKeys();
  const idx = keys.indexOf(historyMonthKey);
  document.getElementById("prevMonthBtn").disabled = idx <= 0;
  document.getElementById("nextMonthBtn").disabled = idx === -1 || idx >= keys.length - 1;
  document.getElementById("historyMonthLabel").textContent = getMonthLabel(historyMonthKey);

  const stats = computeMonthStats(historyMonthKey);

  document.getElementById("sumSalary").textContent = formatMoney(stats.month.salary);
  document.getElementById("sumSpent").textContent = formatMoney(stats.totalSpent);
  document.getElementById("sumRemaining").textContent = formatMoney(stats.remaining);
  document.getElementById("sumCarry").textContent = formatMoney(stats.month.carryForward);

  const deltaEl = document.getElementById("comparisonDelta");
  if (stats.prevTotal === null) {
    deltaEl.textContent = "No data for the previous month";
    deltaEl.className = "comparison-delta";
  } else if (stats.prevTotal === 0) {
    deltaEl.textContent = stats.totalSpent > 0 ? "Spending started this month" : "No spending in either month";
    deltaEl.className = "comparison-delta";
  } else {
    const deltaPct = ((stats.totalSpent - stats.prevTotal) / stats.prevTotal) * 100;
    const up = deltaPct >= 0;
    deltaEl.textContent = `${up ? "▲" : "▼"} ${Math.abs(deltaPct).toFixed(0)}% ${up ? "more" : "less"} than previous month`;
    deltaEl.className = `comparison-delta ${up ? "up" : "down"}`;
  }

  const topCat = stats.topCategoryId ? categoryById(stats.topCategoryId) : null;
  document.getElementById("topCategoryText").textContent = topCat
    ? `${topCat.emoji} ${topCat.name} (${formatMoney(stats.topCategoryAmount)})`
    : "—";

  renderCategoryLegend(stats);
  renderCharts(stats);

  const all = [...stats.month.expenses].sort((a, b) => b.timestamp - a.timestamp);
  renderExpenseList(document.getElementById("allExpenseList"), all, document.getElementById("noAllMsg"), true);
}

function renderCategoryLegend(stats) {
  const legend = document.getElementById("categoryLegend");
  const emptyMsg = document.getElementById("noBreakdownMsg");
  legend.innerHTML = "";

  const entries = Object.entries(stats.categoryTotals).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    emptyMsg.classList.remove("hidden");
    return;
  }
  emptyMsg.classList.add("hidden");

  entries.forEach(([id, amount]) => {
    const cat = categoryById(id);
    const pct = (amount / stats.totalSpent) * 100;
    const row = document.createElement("div");
    row.className = "legend-row";
    row.innerHTML = `
      <span class="legend-left"><span class="legend-dot" style="background:${cat.color}"></span>${cat.emoji} ${cat.name}</span>
      <span>${formatMoney(amount)} (${pct.toFixed(0)}%)</span>
    `;
    legend.appendChild(row);
  });
}

/* ---------------------------------------------------------------------
   CHARTS (Chart.js)
--------------------------------------------------------------------- */

let pieChartInstance = null;
let lineChartInstance = null;

function renderCharts(stats) {
  const pieWrap = document.getElementById("categoryPieWrap");
  const entries = Object.entries(stats.categoryTotals).sort((a, b) => b[1] - a[1]);

  const textColor = getComputedStyle(document.body).getPropertyValue("--text-light").trim();
  const gridColor = getComputedStyle(document.body).getPropertyValue("--border").trim();
  const cardBg = getComputedStyle(document.body).getPropertyValue("--card-bg-solid").trim();

  if (pieChartInstance) { pieChartInstance.destroy(); pieChartInstance = null; }
  if (lineChartInstance) { lineChartInstance.destroy(); lineChartInstance = null; }

  if (entries.length === 0) {
    pieWrap.classList.add("hidden");
  } else {
    pieWrap.classList.remove("hidden");
    pieChartInstance = new Chart(document.getElementById("categoryPieChart"), {
      type: "doughnut",
      data: {
        labels: entries.map(([id]) => categoryById(id).name),
        datasets: [{
          data: entries.map(([, amt]) => amt),
          backgroundColor: entries.map(([id]) => categoryById(id).color),
          borderColor: cardBg,
          borderWidth: 2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: { legend: { display: false } },
      },
    });
  }

  lineChartInstance = new Chart(document.getElementById("dailyLineChart"), {
    type: "line",
    data: {
      labels: stats.dailyTotals.map((_, i) => i + 1),
      datasets: [{
        label: "Spent",
        data: stats.dailyTotals,
        borderColor: "#ff3b3b",
        backgroundColor: "rgba(255, 59, 59, 0.15)",
        tension: 0.35,
        fill: true,
        pointRadius: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: textColor, maxTicksLimit: 6 }, grid: { color: gridColor } },
        y: { ticks: { color: textColor }, grid: { color: gridColor }, beginAtZero: true },
      },
    },
  });
}

/* ---------------------------------------------------------------------
   RENDER: SAVINGS SCREEN
--------------------------------------------------------------------- */

function renderSavings() {
  const total = getSavingsTotal();
  animateNumber(document.getElementById("savingsTotalAmount"), total);
  document.getElementById("savingsTargetDisplay").textContent = formatMoney(state.savings.target);

  const pct = state.savings.target > 0 ? Math.min(100, (total / state.savings.target) * 100) : 0;
  document.getElementById("savingsProgressFill").style.width = `${pct}%`;

  const sorted = [...state.savings.entries].sort((a, b) => b.timestamp - a.timestamp);
  const listEl = document.getElementById("savingsList");
  const emptyEl = document.getElementById("noSavingsMsg");
  listEl.innerHTML = "";
  if (sorted.length === 0) {
    emptyEl.classList.remove("hidden");
  } else {
    emptyEl.classList.add("hidden");
    sorted.forEach((entry) => {
      const li = document.createElement("li");
      li.className = "expense-item";
      li.innerHTML = `
        <div class="expense-icon">💰</div>
        <div class="expense-info">
          <p class="cat-name">Savings deposit</p>
          <p class="note-date">${entry.date}</p>
        </div>
        <div class="expense-amount" style="color:var(--green)">+${formatMoney(entry.amount)}</div>
        <button class="expense-delete" aria-label="Delete">✕</button>
      `;
      li.querySelector(".expense-delete").addEventListener("click", () => {
        if (!confirm("Delete this savings entry?")) return;
        state.savings.entries = state.savings.entries.filter((e) => e.id !== entry.id);
        saveData();
        renderSavings();
        showToast("Entry deleted");
      });
      listEl.appendChild(li);
    });
  }
}

/* ---------------------------------------------------------------------
   RENDER: SETTINGS SCREEN
--------------------------------------------------------------------- */

function renderSettings() {
  const listEl = document.getElementById("categoryManageList");
  listEl.innerHTML = "";
  state.customCategories.forEach((cat) => {
    const li = document.createElement("li");
    li.className = "expense-item";
    li.innerHTML = `
      <div class="expense-icon">${cat.emoji}</div>
      <div class="expense-info"><p class="cat-name">${escapeHtml(cat.name)}</p></div>
      <button class="expense-delete" aria-label="Delete">✕</button>
    `;
    li.querySelector(".expense-delete").addEventListener("click", () => deleteCustomCategory(cat.id));
    listEl.appendChild(li);
  });
  if (state.customCategories.length === 0) {
    const p = document.createElement("p");
    p.className = "empty-msg";
    p.textContent = "No custom categories yet. The 8 default categories are always available.";
    listEl.appendChild(p);
  }

  document.getElementById("reminderToggle").checked = state.settings.reminderEnabled;
  document.getElementById("reminderTime").value = state.settings.reminderTime;
  document.getElementById("overspendToggle").checked = state.settings.overspendWarningsEnabled;
}

document.getElementById("clearDataBtn").addEventListener("click", () => {
  if (!confirm("This will permanently delete all your data. Continue?")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = defaultData();
  ensureCurrentMonth();
  switchTab("home");
  showToast("All data has been reset");
});

/* ---------------------------------------------------------------------
   NOTIFICATIONS (best-effort daily reminder + overspend alert)
   NOTE: This is a no-backend app, so reminders only fire while the app
   (or installed PWA) is open/running — there is no push server behind it.
--------------------------------------------------------------------- */

function maybeShowNotifBanner() {
  const banner = document.getElementById("notifBanner");
  const dismissed = localStorage.getItem("notifBannerDismissed") === "true";
  const supported = "Notification" in window;
  if (!supported || dismissed || Notification.permission !== "default") {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
}

document.getElementById("dismissNotifBtn").addEventListener("click", () => {
  localStorage.setItem("notifBannerDismissed", "true");
  document.getElementById("notifBanner").classList.add("hidden");
});

document.getElementById("enableNotifBtn").addEventListener("click", async () => {
  if (!("Notification" in window)) {
    showToast("Notifications aren't supported on this device");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    state.settings.reminderEnabled = true;
    saveData();
    showToast("Notifications enabled 🔔");
  }
  document.getElementById("notifBanner").classList.add("hidden");
});

document.getElementById("reminderToggle").addEventListener("change", async (e) => {
  if (e.target.checked && Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      e.target.checked = false;
      showToast("Permission denied — enable notifications in browser settings");
      return;
    }
  }
  state.settings.reminderEnabled = e.target.checked;
  saveData();
});

document.getElementById("reminderTime").addEventListener("change", (e) => {
  state.settings.reminderTime = e.target.value;
  saveData();
});

document.getElementById("overspendToggle").addEventListener("change", async (e) => {
  if (e.target.checked && Notification.permission !== "granted") {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      e.target.checked = false;
      showToast("Permission denied — enable notifications in browser settings");
      return;
    }
  }
  state.settings.overspendWarningsEnabled = e.target.checked;
  saveData();
});

function showNotification(title, body) {
  const options = { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png" };
  if (navigator.serviceWorker) {
    navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, options));
  } else {
    new Notification(title, options);
  }
}

function checkReminder() {
  const { reminderEnabled, reminderTime, lastReminderDate } = state.settings;
  if (!reminderEnabled || Notification.permission !== "granted") return;

  const now = new Date();
  const todayKey = formatDateKey(now);
  if (lastReminderDate === todayKey) return;

  const [h, m] = reminderTime.split(":").map(Number);
  const reminderMinutes = h * 60 + m;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (nowMinutes >= reminderMinutes) {
    showNotification("💰 Don't forget to log today's expenses!", "Tap to open Finance Assistant and add what you spent today.");
    state.settings.lastReminderDate = todayKey;
    saveData();
  }
}

function checkOverspendWarning() {
  if (!state.settings.overspendWarningsEnabled || Notification.permission !== "granted") return;

  const todayKey = formatDateKey(new Date());
  if (state.settings.lastOverspendWarningDate === todayKey) return;

  const status = computeStatus();
  if (status.overspendWarningDays !== null) {
    const body = status.overspendWarningDays === 0
      ? "You've already used up this month's balance."
      : `At your current pace, you may run out of balance in ${status.overspendWarningDays} day(s).`;
    showNotification("⚠️ Overspending alert", body);
    state.settings.lastOverspendWarningDate = todayKey;
    saveData();
  }
}

setInterval(() => { checkReminder(); checkOverspendWarning(); }, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { checkReminder(); checkOverspendWarning(); }
});

/* ---------------------------------------------------------------------
   SERVICE WORKER REGISTRATION (offline + installable PWA)
--------------------------------------------------------------------- */

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch((err) => {
      console.warn("Service worker registration failed:", err);
    });
  });
}

/* ---------------------------------------------------------------------
   BOOT
--------------------------------------------------------------------- */

renderHome();
checkReminder();
checkOverspendWarning();
