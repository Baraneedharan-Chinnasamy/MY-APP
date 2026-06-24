/* =====================================================================
   PERSONAL FINANCE ASSISTANT — script.js
   Plain JS, no frameworks (Chart.js is the only external lib, via CDN).
   All data lives in localStorage. Change CURRENCY below to switch symbols.
===================================================================== */

const CURRENCY = "₹";
const STORAGE_KEY = "expenseTrackerData";

const CATEGORIES = [
  { id: "food", name: "Food", emoji: "🍔", color: "#5b5bf6" },
  { id: "travel", name: "Travel", emoji: "🚗", color: "#22c1c3" },
  { id: "rent", name: "Rent", emoji: "🏠", color: "#f59e0b" },
  { id: "shopping", name: "Shopping", emoji: "🛍️", color: "#ec4899" },
  { id: "bills", name: "Bills", emoji: "💡", color: "#3b82f6" },
  { id: "health", name: "Health", emoji: "💊", color: "#ef4444" },
  { id: "fun", name: "Fun", emoji: "🎬", color: "#8b5cf6" },
  { id: "other", name: "Other", emoji: "📦", color: "#6b7090" },
];

/* ---------------------------------------------------------------------
   DATA LAYER — everything reads/writes through here
--------------------------------------------------------------------- */

function defaultData() {
  return {
    months: {},
    currentMonth: null,
    recentCategories: [],
    settings: {
      reminderEnabled: false,
      reminderTime: "20:00",
      lastReminderDate: null,
      overspendWarningsEnabled: true,
      lastOverspendWarningDate: null,
      theme: "light",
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

// Detects month change and rolls the previous balance forward.
// This is what makes the "monthly reset" automatic — it runs every time the app opens.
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
    salary: prev ? prev.salary : 0,
    savingsTarget: prev ? prev.savingsTarget : 0,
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

function categoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || { name: "Other", emoji: "📦", color: "#6b7090" };
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Animated count-up for headline numbers — gives the "premium" feel the
// rest of the UI is going for without needing any extra library.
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
   INSIGHTS ENGINE — all derived numbers used by Home + Insights screens
--------------------------------------------------------------------- */

function computeInsights() {
  const month = getCurrentMonthData();
  const totalSpent = sumExpenses(month.expenses);
  const remaining = month.salary + month.carryForward - totalSpent;

  const now = new Date();
  const daysInMonth = getDaysInMonth(state.currentMonth);
  const isRealCurrentMonth = state.currentMonth === getMonthKey(now);
  const daysPassed = isRealCurrentMonth ? now.getDate() : daysInMonth;
  const daysLeft = Math.max(0, daysInMonth - daysPassed);
  const avgDailySpend = daysPassed > 0 ? totalSpent / daysPassed : 0;

  // How much can still be spent per day and still hit the savings goal.
  const dailyBudget = daysLeft > 0
    ? Math.max(0, (remaining - month.savingsTarget) / daysLeft)
    : Math.max(0, remaining - month.savingsTarget);

  const idealDailyPace = daysInMonth > 0
    ? Math.max(0, (month.salary + month.carryForward - month.savingsTarget) / daysInMonth)
    : 0;

  let message, messageLevel, icon;
  if (month.salary <= 0) {
    message = "Add your monthly salary to unlock personalized insights";
    messageLevel = "info";
    icon = "💡";
  } else if (avgDailySpend > idealDailyPace * 1.15) {
    message = "You are spending faster than usual";
    messageLevel = "warn";
    icon = "⚠️";
  } else if (avgDailySpend < idealDailyPace * 0.85) {
    message = "Great pace! You're well under budget";
    messageLevel = "good";
    icon = "🎉";
  } else {
    message = "You are on track this month";
    messageLevel = "good";
    icon = "✅";
  }

  // Project forward at the current average daily pace.
  const projectedEndBalance = remaining - avgDailySpend * daysLeft;

  let overspendWarningDays = null;
  if (remaining <= 0 && totalSpent > 0) {
    overspendWarningDays = 0;
  } else if (avgDailySpend > 0) {
    const daysUntilZero = remaining / avgDailySpend;
    if (daysUntilZero < daysLeft) overspendWarningDays = Math.max(1, Math.round(daysUntilZero));
  }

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

  const prevMonth = state.months[getPreviousMonthKey(state.currentMonth)];
  const lastMonthTotal = prevMonth ? sumExpenses(prevMonth.expenses) : null;

  return {
    totalSpent, remaining, avgDailySpend, dailyBudget, daysLeft, daysPassed, daysInMonth,
    message, messageLevel, icon, overspendWarningDays, projectedEndBalance,
    categoryTotals, topCategoryId, topCategoryAmount, dailyTotals, lastMonthTotal,
  };
}

/* ---------------------------------------------------------------------
   THEME (light / dark)
--------------------------------------------------------------------- */

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document.getElementById("themeToggleBtn").textContent = theme === "dark" ? "☀️" : "🌙";
}

function toggleTheme() {
  state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
  saveData();
  applyTheme(state.settings.theme);
  renderInsights(); // re-draw charts with theme-correct colors
}

/* ---------------------------------------------------------------------
   STATE & INITIAL RENDER
--------------------------------------------------------------------- */

let state = loadData();
let selectedCategory = CATEGORIES[0].id;

ensureCurrentMonth();
applyTheme(state.settings.theme);

/* ---------------------------------------------------------------------
   NAVIGATION
--------------------------------------------------------------------- */

const screens = {
  home: document.getElementById("screen-home"),
  add: document.getElementById("screen-add"),
  insights: document.getElementById("screen-insights"),
};
const navButtons = document.querySelectorAll(".nav-btn");

function switchTab(tab) {
  Object.entries(screens).forEach(([name, el]) => el.classList.toggle("active", name === tab));
  navButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.nav === tab));
  if (tab === "home") renderHome();
  if (tab === "add") renderAddScreen();
  if (tab === "insights") renderInsights();
}

document.querySelectorAll("[data-nav]").forEach((el) => {
  el.addEventListener("click", () => switchTab(el.dataset.nav));
});

document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);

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
   MODAL (used for editing salary & savings target)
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
modalOverlay.addEventListener("click", (e) => {
  if (e.target === modalOverlay) closeModal();
});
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

document.getElementById("editSavingsBtn").addEventListener("click", () => {
  const month = getCurrentMonthData();
  openModal("Set Savings Target", month.savingsTarget, (value) => {
    month.savingsTarget = value;
    saveData();
    renderHome();
    showToast("Savings target updated");
  });
});

/* ---------------------------------------------------------------------
   RENDER: HOME SCREEN
--------------------------------------------------------------------- */

function renderHome() {
  document.getElementById("monthTitle").textContent = getMonthLabel(state.currentMonth);

  const month = getCurrentMonthData();
  const insights = computeInsights();

  animateNumber(document.getElementById("remainingBalance"), insights.remaining);
  document.getElementById("salaryDisplay").textContent = formatMoney(month.salary);
  document.getElementById("totalExpenseDisplay").textContent = formatMoney(insights.totalSpent);

  const carryCard = document.getElementById("carryForwardCard");
  if (month.carryForward !== 0) {
    carryCard.classList.remove("hidden");
    document.getElementById("carryForwardDisplay").textContent = formatMoney(month.carryForward);
    document.getElementById("carryForwardDisplay").style.color = month.carryForward < 0 ? "var(--red)" : "var(--green)";
  } else {
    carryCard.classList.add("hidden");
  }

  const saved = Math.max(0, insights.remaining);
  const target = month.savingsTarget;
  const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
  document.getElementById("savingsProgressFill").style.width = `${pct}%`;
  document.getElementById("savingsCurrent").textContent = formatMoney(saved);
  document.getElementById("savingsTarget").textContent = formatMoney(target);

  // Smart insight banner
  const banner = document.getElementById("insightBanner");
  banner.classList.remove("warn", "danger");
  if (insights.messageLevel === "warn") banner.classList.add("warn");
  document.getElementById("insightIcon").textContent = insights.icon;
  document.getElementById("insightText").textContent = insights.message;

  // Daily budget suggestion
  document.getElementById("dailyBudgetAmount").textContent = `${formatMoney(insights.dailyBudget)} / day`;
  document.getElementById("dailyBudgetHint").textContent = insights.daysLeft > 0
    ? `for the remaining ${insights.daysLeft} day${insights.daysLeft === 1 ? "" : "s"} of this month`
    : "this is the last day of the month";

  const recent = [...month.expenses].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  renderExpenseList(document.getElementById("recentExpenseList"), recent, document.getElementById("noExpensesMsg"));

  maybeShowNotifBanner();
}

function renderExpenseList(listEl, expenses, emptyMsgEl) {
  listEl.innerHTML = "";
  if (expenses.length === 0) {
    emptyMsgEl.classList.remove("hidden");
    return;
  }
  emptyMsgEl.classList.add("hidden");
  expenses.forEach((exp) => listEl.appendChild(buildExpenseRow(exp)));
}

function buildExpenseRow(exp) {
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
    <button class="expense-delete" aria-label="Delete">✕</button>
  `;
  li.querySelector(".expense-delete").addEventListener("click", () => deleteExpense(exp.id));
  return li;
}

function deleteExpense(id) {
  if (!confirm("Delete this expense?")) return;
  const month = getCurrentMonthData();
  month.expenses = month.expenses.filter((e) => e.id !== id);
  saveData();
  renderHome();
  renderAddScreen();
  renderInsights();
  showToast("Expense deleted");
}

/* ---------------------------------------------------------------------
   RENDER: ADD EXPENSE SCREEN
--------------------------------------------------------------------- */

const categoryGrid = document.getElementById("categoryGrid");
CATEGORIES.forEach((cat) => {
  const btn = document.createElement("button");
  btn.className = "category-btn";
  btn.dataset.id = cat.id;
  btn.innerHTML = `<span class="emoji">${cat.emoji}</span><span class="name">${cat.name}</span>`;
  btn.addEventListener("click", () => selectCategory(cat.id));
  categoryGrid.appendChild(btn);
});

function selectCategory(id) {
  selectedCategory = id;
  document.querySelectorAll(".category-btn").forEach((b) => b.classList.toggle("selected", b.dataset.id === id));
}

function renderAddScreen() {
  selectCategory(selectedCategory);
  renderRecentCategoryChips();

  const month = getCurrentMonthData();
  const todayKey = formatDateKey(new Date());
  const todays = month.expenses.filter((e) => e.date === todayKey).sort((a, b) => b.timestamp - a.timestamp);
  renderExpenseList(document.getElementById("todayExpenseList"), todays, document.getElementById("noTodayMsg"));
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
  const amount = parseFloat(amountInput.value);

  if (isNaN(amount) || amount <= 0) {
    showToast("Enter a valid amount");
    amountInput.focus();
    return;
  }

  const month = getCurrentMonthData();
  const now = new Date();
  month.expenses.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    amount,
    category: selectedCategory,
    note: noteInput.value.trim(),
    date: formatDateKey(now),
    timestamp: now.getTime(),
  });

  trackRecentCategory(selectedCategory);

  // Logging an expense counts as "today handled" — skip the reminder.
  state.settings.lastReminderDate = formatDateKey(now);
  saveData();

  amountInput.value = "";
  noteInput.value = "";

  renderAddScreen();
  showToast("Expense added ✅");
});

/* ---------------------------------------------------------------------
   RENDER: INSIGHTS SCREEN
--------------------------------------------------------------------- */

function renderInsights() {
  const month = getCurrentMonthData();
  const insights = computeInsights();

  document.getElementById("sumSalary").textContent = formatMoney(month.salary);
  document.getElementById("sumSpent").textContent = formatMoney(insights.totalSpent);
  document.getElementById("sumRemaining").textContent = formatMoney(insights.remaining);
  document.getElementById("sumCarry").textContent = formatMoney(month.carryForward);

  // Month-over-month comparison
  document.getElementById("compThisMonth").textContent = formatMoney(insights.totalSpent);
  const deltaEl = document.getElementById("comparisonDelta");
  if (insights.lastMonthTotal === null) {
    document.getElementById("compLastMonth").textContent = "—";
    deltaEl.textContent = "No data for last month yet";
    deltaEl.className = "comparison-delta";
  } else {
    document.getElementById("compLastMonth").textContent = formatMoney(insights.lastMonthTotal);
    if (insights.lastMonthTotal === 0) {
      deltaEl.textContent = insights.totalSpent > 0 ? "Spending started this month" : "No spending in either month";
      deltaEl.className = "comparison-delta";
    } else {
      const deltaPct = ((insights.totalSpent - insights.lastMonthTotal) / insights.lastMonthTotal) * 100;
      const up = deltaPct >= 0;
      deltaEl.textContent = `${up ? "▲" : "▼"} ${Math.abs(deltaPct).toFixed(0)}% ${up ? "more" : "less"} than last month`;
      deltaEl.className = `comparison-delta ${up ? "up" : "down"}`;
    }
  }

  // Forecast
  document.getElementById("forecastBalance").textContent = formatMoney(insights.projectedEndBalance);
  const topCat = insights.topCategoryId ? categoryById(insights.topCategoryId) : null;
  document.getElementById("topCategoryText").textContent = topCat
    ? `${topCat.emoji} ${topCat.name} (${formatMoney(insights.topCategoryAmount)})`
    : "—";

  const warningEl = document.getElementById("overspendWarning");
  if (insights.overspendWarningDays !== null) {
    warningEl.classList.remove("hidden");
    warningEl.textContent = insights.overspendWarningDays === 0
      ? "⚠️ You have already used up this month's balance"
      : `⚠️ You may run out of balance in ${insights.overspendWarningDays} day${insights.overspendWarningDays === 1 ? "" : "s"}`;
  } else {
    warningEl.classList.add("hidden");
  }

  renderCategoryLegend(insights);
  renderCharts(insights);

  const all = [...month.expenses].sort((a, b) => b.timestamp - a.timestamp);
  renderExpenseList(document.getElementById("allExpenseList"), all, document.getElementById("noAllMsg"));

  document.getElementById("reminderToggle").checked = state.settings.reminderEnabled;
  document.getElementById("reminderTime").value = state.settings.reminderTime;
  document.getElementById("overspendToggle").checked = state.settings.overspendWarningsEnabled;
  document.getElementById("darkModeToggle").checked = state.settings.theme === "dark";
}

function renderCategoryLegend(insights) {
  const legend = document.getElementById("categoryLegend");
  const emptyMsg = document.getElementById("noBreakdownMsg");
  legend.innerHTML = "";

  const entries = Object.entries(insights.categoryTotals).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    emptyMsg.classList.remove("hidden");
    return;
  }
  emptyMsg.classList.add("hidden");

  entries.forEach(([id, amount]) => {
    const cat = categoryById(id);
    const pct = (amount / insights.totalSpent) * 100;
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

function renderCharts(insights) {
  const pieWrap = document.getElementById("categoryPieWrap");
  const lineWrap = document.getElementById("dailyLineWrap");
  const entries = Object.entries(insights.categoryTotals).sort((a, b) => b[1] - a[1]);

  const textColor = getComputedStyle(document.body).getPropertyValue("--text-light").trim();
  const gridColor = getComputedStyle(document.body).getPropertyValue("--border").trim();
  const cardBg = getComputedStyle(document.body).getPropertyValue("--card-bg").trim();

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
      labels: insights.dailyTotals.map((_, i) => i + 1),
      datasets: [{
        label: "Spent",
        data: insights.dailyTotals,
        borderColor: "#5b5bf6",
        backgroundColor: "rgba(91, 91, 246, 0.15)",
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
   SETTINGS
--------------------------------------------------------------------- */

document.getElementById("clearDataBtn").addEventListener("click", () => {
  if (!confirm("This will permanently delete all your expense data. Continue?")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = defaultData();
  ensureCurrentMonth();
  applyTheme(state.settings.theme);
  switchTab("home");
  showToast("All data has been reset");
});

document.getElementById("darkModeToggle").addEventListener("change", toggleTheme);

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

  const insights = computeInsights();
  if (insights.overspendWarningDays !== null) {
    const body = insights.overspendWarningDays === 0
      ? "You've already used up this month's balance."
      : `At your current pace, you may run out of balance in ${insights.overspendWarningDays} day(s).`;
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
renderAddScreen();
renderInsights();
checkReminder();
checkOverspendWarning();
