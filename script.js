/* =====================================================================
   PERSONAL EXPENSE TRACKER — script.js
   Plain JS, no frameworks. All data lives in localStorage.
   Change CURRENCY below to switch from ₹ to $, €, etc.
===================================================================== */

const CURRENCY = "₹";
const STORAGE_KEY = "expenseTrackerData";

const CATEGORIES = [
  { id: "food", name: "Food", emoji: "🍔" },
  { id: "travel", name: "Travel", emoji: "🚗" },
  { id: "rent", name: "Rent", emoji: "🏠" },
  { id: "shopping", name: "Shopping", emoji: "🛍️" },
  { id: "bills", name: "Bills", emoji: "💡" },
  { id: "health", name: "Health", emoji: "💊" },
  { id: "fun", name: "Fun", emoji: "🎬" },
  { id: "other", name: "Other", emoji: "📦" },
];

/* ---------------------------------------------------------------------
   DATA LAYER — everything reads/writes through here
--------------------------------------------------------------------- */

function defaultData() {
  return {
    months: {},
    currentMonth: null,
    settings: { reminderEnabled: false, reminderTime: "20:00", lastReminderDate: null },
  };
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return defaultData();
  try {
    const parsed = JSON.parse(raw);
    return { ...defaultData(), ...parsed, settings: { ...defaultData().settings, ...parsed.settings } };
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
  return CATEGORIES.find((c) => c.id === id) || { name: "Other", emoji: "📦" };
}

/* ---------------------------------------------------------------------
   STATE & INITIAL RENDER
--------------------------------------------------------------------- */

let state = loadData();
let selectedCategory = CATEGORIES[0].id;

ensureCurrentMonth();

/* ---------------------------------------------------------------------
   NAVIGATION
--------------------------------------------------------------------- */

const screens = {
  home: document.getElementById("screen-home"),
  add: document.getElementById("screen-add"),
  summary: document.getElementById("screen-summary"),
};
const navButtons = document.querySelectorAll(".nav-btn");

function switchTab(tab) {
  Object.entries(screens).forEach(([name, el]) => el.classList.toggle("active", name === tab));
  navButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.nav === tab));
  if (tab === "home") renderHome();
  if (tab === "add") renderAddScreen();
  if (tab === "summary") renderSummary();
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
  const totalSpent = sumExpenses(month.expenses);
  const remaining = month.salary + month.carryForward - totalSpent;

  document.getElementById("remainingBalance").textContent = formatMoney(remaining);
  document.getElementById("remainingBalance").style.color = remaining < 0 ? "var(--red)" : "";
  document.getElementById("salaryDisplay").textContent = formatMoney(month.salary);
  document.getElementById("totalExpenseDisplay").textContent = formatMoney(totalSpent);

  const carryCard = document.getElementById("carryForwardCard");
  if (month.carryForward !== 0) {
    carryCard.classList.remove("hidden");
    document.getElementById("carryForwardDisplay").textContent = formatMoney(month.carryForward);
    document.getElementById("carryForwardDisplay").style.color = month.carryForward < 0 ? "var(--red)" : "var(--green)";
  } else {
    carryCard.classList.add("hidden");
  }

  const saved = Math.max(0, remaining);
  const target = month.savingsTarget;
  const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
  document.getElementById("savingsProgressFill").style.width = `${pct}%`;
  document.getElementById("savingsCurrent").textContent = formatMoney(saved);
  document.getElementById("savingsTarget").textContent = formatMoney(target);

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

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function deleteExpense(id) {
  if (!confirm("Delete this expense?")) return;
  const month = getCurrentMonthData();
  month.expenses = month.expenses.filter((e) => e.id !== id);
  saveData();
  renderHome();
  renderAddScreen();
  renderSummary();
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
  btn.addEventListener("click", () => {
    selectedCategory = cat.id;
    document.querySelectorAll(".category-btn").forEach((b) => b.classList.toggle("selected", b.dataset.id === cat.id));
  });
  categoryGrid.appendChild(btn);
});

function renderAddScreen() {
  document.querySelectorAll(".category-btn").forEach((b) => b.classList.toggle("selected", b.dataset.id === selectedCategory));

  const month = getCurrentMonthData();
  const todayKey = formatDateKey(new Date());
  const todays = month.expenses.filter((e) => e.date === todayKey).sort((a, b) => b.timestamp - a.timestamp);
  renderExpenseList(document.getElementById("todayExpenseList"), todays, document.getElementById("noTodayMsg"));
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
  saveData();

  // Logging an expense counts as "today handled" — skip the reminder.
  state.settings.lastReminderDate = formatDateKey(now);
  saveData();

  amountInput.value = "";
  noteInput.value = "";

  renderAddScreen();
  showToast("Expense added ✅");

  const list = document.getElementById("todayExpenseList");
  if (list.firstChild) list.firstChild.classList.add("expense-item");
});

/* ---------------------------------------------------------------------
   RENDER: SUMMARY SCREEN
--------------------------------------------------------------------- */

function renderSummary() {
  const month = getCurrentMonthData();
  const totalSpent = sumExpenses(month.expenses);
  const remaining = month.salary + month.carryForward - totalSpent;

  document.getElementById("sumSalary").textContent = formatMoney(month.salary);
  document.getElementById("sumSpent").textContent = formatMoney(totalSpent);
  document.getElementById("sumRemaining").textContent = formatMoney(remaining);
  document.getElementById("sumCarry").textContent = formatMoney(month.carryForward);

  renderCategoryBreakdown(month, totalSpent);

  const all = [...month.expenses].sort((a, b) => b.timestamp - a.timestamp);
  renderExpenseList(document.getElementById("allExpenseList"), all, document.getElementById("noAllMsg"));

  document.getElementById("reminderToggle").checked = state.settings.reminderEnabled;
  document.getElementById("reminderTime").value = state.settings.reminderTime;
}

function renderCategoryBreakdown(month, totalSpent) {
  const container = document.getElementById("categoryBreakdown");
  const emptyMsg = document.getElementById("noBreakdownMsg");
  container.innerHTML = "";

  if (totalSpent === 0) {
    emptyMsg.classList.remove("hidden");
    return;
  }
  emptyMsg.classList.add("hidden");

  const totals = {};
  month.expenses.forEach((e) => {
    totals[e.category] = (totals[e.category] || 0) + e.amount;
  });

  Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .forEach(([catId, amount]) => {
      const cat = categoryById(catId);
      const pct = (amount / totalSpent) * 100;
      const row = document.createElement("div");
      row.className = "breakdown-row";
      row.innerHTML = `
        <div class="breakdown-top">
          <span>${cat.emoji} ${cat.name}</span>
          <span>${formatMoney(amount)} (${pct.toFixed(0)}%)</span>
        </div>
        <div class="breakdown-bar"><div class="breakdown-bar-fill" style="width:${pct}%"></div></div>
      `;
      container.appendChild(row);
    });
}

document.getElementById("clearDataBtn").addEventListener("click", () => {
  if (!confirm("This will permanently delete all your expense data. Continue?")) return;
  localStorage.removeItem(STORAGE_KEY);
  state = defaultData();
  ensureCurrentMonth();
  switchTab("home");
  showToast("All data has been reset");
});

/* ---------------------------------------------------------------------
   NOTIFICATIONS (best-effort daily reminder)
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
    showToast("Daily reminders enabled 🔔");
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

function showReminderNotification() {
  const title = "💰 Don't forget to log today's expenses!";
  const options = {
    body: "Tap to open Expense Tracker and add what you spent today.",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
  };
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
    showReminderNotification();
    state.settings.lastReminderDate = todayKey;
    saveData();
  }
}

setInterval(checkReminder, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkReminder();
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
renderSummary();
checkReminder();
