const STORAGE_KEY = "taskly-tasks";
const THEME_KEY = "taskly-theme";
const STATUSES = ["todo", "inprogress", "done"];

const taskForm = document.querySelector("#taskForm");
const taskInput = document.querySelector("#taskInput");
const board = document.querySelector(".board");
const clearCompletedButton = document.querySelector("#clearCompleted");
const itemsLeft = document.querySelector("#itemsLeft");
const itemsInProgress = document.querySelector("#itemsInProgress");
const itemsDone = document.querySelector("#itemsDone");
const progressCount = document.querySelector("#progressCount");
const themeToggle = document.querySelector("#themeToggle");
const todayDate = document.querySelector("#todayDate");

const storageStatus = document.querySelector("#storageStatus");
const addTaskButton = taskForm.querySelector("button");
const accountPanel = document.querySelector("#accountPanel");
const accountForm = document.querySelector("#accountForm");
const accountTitle = document.querySelector("#accountTitle");
const accountSubmit = document.querySelector("#accountSubmit");
const accountMode = document.querySelector("#accountMode");
const usernameInput = document.querySelector("#username");
const passwordInput = document.querySelector("#password");
const showLoginPassword = document.querySelector("#showLoginPassword");
const accountStatus = document.querySelector("#accountStatus");
const sessionStatus = document.querySelector("#sessionStatus");
const taskWorkspace = document.querySelector("#taskWorkspace");
const activeUsername = document.querySelector("#activeUsername");
const profilePanel = document.querySelector("#profilePanel");
const profileUsername = document.querySelector("#profileUsername");
const profileCreated = document.querySelector("#profileCreated");
const passwordPanel = document.querySelector("#passwordPanel");
const passwordForm = document.querySelector("#passwordForm");
const passwordStatus = document.querySelector("#passwordStatus");
const currentPassword = document.querySelector("#currentPassword");
const newPassword = document.querySelector("#newPassword");
const showPasswords = document.querySelector("#showPasswords");
const signOut = document.querySelector("#signOut");
const importTasks = document.querySelector("#importTasks");
const taskHistory = document.querySelector("#taskHistory");
const historyStatus = document.querySelector("#historyStatus");
const historyEntries = document.querySelector("#historyEntries");
const historyCalendar = document.querySelector("#historyCalendar");
const historyMonth = document.querySelector("#historyMonth");
const historyDay = document.querySelector("#historyDay");
const previousHistoryMonth = document.querySelector("#previousHistoryMonth");
const nextHistoryMonth = document.querySelector("#nextHistoryMonth");
const historyDate = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
const historyTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const statusNames = { todo: "To do", inprogress: "In progress", done: "Done" };
let historyRequest = 0;
let historyDays = new Map();
let selectedHistoryDate = new Date();
let visibleHistoryMonth = selectedHistoryDate;
let historyLoaded = false;
let creatingAccount = false;
let tasks = [];
let ready = false;
let pending = false;

function loadTasks() {
  try {
    const savedTasks = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(savedTasks)) {
      return [];
    }

    return savedTasks
      .filter((task) => task && typeof task.id === "string" && typeof task.text === "string")
      .map((task) => ({
        id: task.id,
        text: task.text,
        status: STATUSES.includes(task.status)
          ? task.status
          : task.completed
            ? "done"
            : "todo",
      }));
  } catch {
    return [];
  }
}

async function request(path, operation) {
  const response = await fetch(path, operation && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(operation),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || "Could not reach Taskly. Please try again.");
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function showSignedOut(message = "") {
  ready = false;
  tasks = [];
  render();
  taskInput.value = "";
  activeUsername.textContent = "";
  activeUsername.setAttribute("aria-expanded", "false");
  profilePanel.hidden = true;
  profileUsername.textContent = "";
  profileCreated.textContent = "";
  passwordPanel.open = false;
  passwordForm.reset();
  passwordStatus.textContent = "";
  storageStatus.textContent = "";
  historyRequest += 1;
  taskHistory.open = false;
  historyDays.clear();
  historyLoaded = false;
  selectedHistoryDate = new Date();
  visibleHistoryMonth = selectedHistoryDate;
  historyCalendar.replaceChildren();
  historyEntries.replaceChildren();
  historyStatus.textContent = "";
  taskWorkspace.hidden = true;
  accountPanel.hidden = false;
  accountStatus.textContent = message;
}

function renderHistoryDay() {
  const day = historyDate.format(selectedHistoryDate);
  historyDay.textContent = day;
  historyEntries.replaceChildren();
  const events = historyDays.get(day) || [];
  for (const event of events) {
    const descriptions = {
      added: "Added",
      moved: `Moved to ${statusNames[event.status]}`,
      removed: "Removed",
    };
    const entry = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = event.occurred_at;
    time.textContent = historyTime.format(new Date(event.occurred_at));
    entry.append(time, ` · ${descriptions[event.action]} · ${event.text}`);
    historyEntries.append(entry);
  }
  if (historyLoaded) {
    historyStatus.textContent = events.length ? "" : "No task activity on this day.";
  }
}

function renderHistoryCalendar() {
  const year = visibleHistoryMonth.getFullYear();
  const month = visibleHistoryMonth.getMonth();
  const firstDay = new Date(year, month, 1);
  const dayCount = new Date(year, month + 1, 0).getDate();
  const today = historyDate.format(new Date());
  const selected = historyDate.format(selectedHistoryDate);
  historyMonth.textContent = monthFormat.format(firstDay);
  historyCalendar.replaceChildren();

  for (let weekday = 0; weekday < 7; weekday += 1) {
    const label = document.createElement("span");
    label.textContent = weekdayFormat.format(new Date(2024, 0, weekday + 1));
    historyCalendar.append(label);
  }
  for (let blank = 0; blank < (firstDay.getDay() + 6) % 7; blank += 1) {
    const spacer = document.createElement("span");
    spacer.setAttribute("aria-hidden", "true");
    historyCalendar.append(spacer);
  }
  for (let day = 1; day <= dayCount; day += 1) {
    const date = new Date(year, month, day);
    const label = historyDate.format(date);
    const hasActivity = historyDays.has(label);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = day;
    button.setAttribute("aria-label", hasActivity ? `${label}, task activity` : label);
    button.setAttribute("aria-pressed", String(label === selected));
    if (label === today) button.setAttribute("aria-current", "date");
    button.classList.toggle("has-activity", hasActivity);
    button.addEventListener("click", () => {
      historyCalendar.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
      selectedHistoryDate = date;
      renderHistoryDay();
    });
    historyCalendar.append(button);
  }
}

function changeHistoryMonth(offset) {
  visibleHistoryMonth = new Date(visibleHistoryMonth.getFullYear(), visibleHistoryMonth.getMonth() + offset, 1);
  selectedHistoryDate = visibleHistoryMonth;
  renderHistoryCalendar();
  renderHistoryDay();
}

previousHistoryMonth.addEventListener("click", () => changeHistoryMonth(-1));
nextHistoryMonth.addEventListener("click", () => changeHistoryMonth(1));

async function loadHistory() {
  const requestId = ++historyRequest;
  historyStatus.textContent = "Loading task history…";
  try {
    const events = await request("/api/history");
    if (requestId !== historyRequest) return;

    historyDays = new Map();
    for (const event of events) {
      const day = historyDate.format(new Date(event.occurred_at));
      if (!historyDays.has(day)) historyDays.set(day, []);
      historyDays.get(day).push(event);
    }
    historyLoaded = true;
    renderHistoryCalendar();
    renderHistoryDay();
  } catch (error) {
    if (requestId !== historyRequest) return;
    if (error.status === 401) {
      showSignedOut("Your session expired. Sign in again.");
    } else {
      historyStatus.textContent = "Could not load task history. Reopen it to try again.";
    }
  }
}

taskHistory.addEventListener("toggle", () => {
  if (taskHistory.open) {
    renderHistoryCalendar();
    renderHistoryDay();
    loadHistory();
  }
});

async function saveTaskChange(operation) {
  if (!ready || pending) {
    return false;
  }
  pending = true;
  addTaskButton.disabled = true;
  signOut.disabled = true;
  importTasks.disabled = true;
  storageStatus.textContent = "";
  try {
    tasks = await request("/api/tasks", operation);
    render();
    if (taskHistory.open) loadHistory();
    return true;
  } catch (error) {
    if (error.status === 401) {
      showSignedOut("Your session expired. Sign in again.");
    } else {
      storageStatus.textContent = "Could not save your change. Please try again.";
    }
    return false;
  } finally {
    pending = false;
    addTaskButton.disabled = false;
    signOut.disabled = false;
    importTasks.disabled = false;
  }
}

async function showBoard({ username, created_at }) {
  accountPanel.hidden = true;
  taskWorkspace.hidden = false;
  activeUsername.textContent = username;
  profileUsername.textContent = username;
  if (created_at) {
    const creationDate = document.createElement("time");
    creationDate.dateTime = created_at;
    creationDate.textContent = historyDate.format(new Date(created_at));
    profileCreated.replaceChildren(creationDate);
  } else {
    profileCreated.textContent = "Date wasn’t recorded";
  }
  importTasks.hidden = loadTasks().length === 0;
  signOut.disabled = true;
  addTaskButton.disabled = true;
  try {
    tasks = await request("/api/tasks");
    ready = true;
    addTaskButton.disabled = false;
    render();
  } catch (error) {
    if (error.status === 401) {
      showSignedOut("Your session expired. Sign in again.");
    } else {
      storageStatus.textContent = "Could not load tasks. Reload this page to try again.";
    }
  } finally {
    signOut.disabled = false;
  }
}

async function initializeSession() {
  try {
    const account = await request("/api/session");
    sessionStatus.textContent = "";
    if (account.username) {
      await showBoard(account);
    } else {
      showSignedOut();
    }
  } catch {
    sessionStatus.textContent = "Could not connect. Start the Taskly server and reload this page.";
  }
}

function setAccountMode(signup) {
  creatingAccount = signup;
  accountTitle.textContent = creatingAccount ? "Create an account" : "Sign in";
  accountSubmit.textContent = creatingAccount ? "Create account" : "Sign in";
  accountMode.textContent = creatingAccount ? "Back to sign in" : "Create an account";
  passwordInput.autocomplete = creatingAccount ? "new-password" : "current-password";
  showLoginPassword.checked = false;
  passwordInput.type = "password";
  accountStatus.textContent = "";
}

accountMode.addEventListener("click", () => setAccountMode(!creatingAccount));

showLoginPassword.addEventListener("change", () => {
  passwordInput.type = showLoginPassword.checked ? "text" : "password";
});

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (accountSubmit.disabled) return;
  accountSubmit.disabled = true;
  accountMode.disabled = true;
  accountStatus.textContent = "";
  try {
    const account = await request("/api/session", {
      action: creatingAccount ? "signup" : "login",
      username: usernameInput.value,
      password: passwordInput.value,
    });
    passwordInput.value = "";
    setAccountMode(false);
    await showBoard(account);
  } catch (error) {
    accountStatus.textContent = error.message;
  } finally {
    accountSubmit.disabled = false;
    accountMode.disabled = false;
  }
});

activeUsername.addEventListener("click", () => {
  profilePanel.hidden = !profilePanel.hidden;
  activeUsername.setAttribute("aria-expanded", String(!profilePanel.hidden));
  if (profilePanel.hidden) {
    passwordForm.reset();
    passwordPanel.open = false;
  } else if (taskHistory.open) {
    loadHistory();
  }
});

showPasswords.addEventListener("change", () => {
  currentPassword.type = newPassword.type = showPasswords.checked ? "text" : "password";
});

passwordForm.addEventListener("reset", () => {
  currentPassword.type = newPassword.type = "password";
});

passwordPanel.addEventListener("toggle", () => {
  if (!passwordPanel.open) passwordForm.reset();
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = passwordForm.querySelector("button");
  if (submit.disabled) return;
  submit.disabled = true;
  passwordStatus.textContent = "";
  const username = profileUsername.textContent;
  try {
    await request("/api/session", {
      action: "changePassword",
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
    });
    if (profileUsername.textContent !== username) return;
    passwordForm.reset();
    passwordStatus.textContent = "Password updated. Other sessions were signed out.";
  } catch (error) {
    if (profileUsername.textContent !== username) return;
    if (error.status === 401) {
      showSignedOut(error.message);
    } else {
      passwordStatus.textContent = error.message;
    }
  } finally {
    submit.disabled = false;
  }
});

signOut.addEventListener("click", async () => {
  const wasReady = ready;
  signOut.disabled = true;
  ready = false;
  addTaskButton.disabled = true;
  try {
    await request("/api/session", { action: "logout" });
    showSignedOut();
    usernameInput.focus();
  } catch {
    ready = wasReady;
    addTaskButton.disabled = !ready;
    storageStatus.textContent = "Could not sign out. Please try again.";
  } finally {
    signOut.disabled = false;
  }
});

importTasks.addEventListener("click", async () => {
  const savedTasks = loadTasks();
  if (savedTasks.length && await saveTaskChange({ action: "import", tasks: savedTasks })) {
    localStorage.removeItem(STORAGE_KEY);
    importTasks.hidden = true;
  }
});

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value;
  return element.innerHTML.replaceAll('"', "&quot;");
}

function render() {
  const counts = {};
  STATUSES.forEach((status) => {
    const statusTasks = tasks.filter((task) => task.status === status);
    counts[status] = statusTasks.length;
    const list = document.querySelector(`[data-list="${status}"]`);
    const column = document.querySelector(`[data-status="${status}"]`);

    list.innerHTML = statusTasks
      .map(
        (task) => `
          <li class="task-card" data-id="${escapeHtml(task.id)}" data-status="${status}" draggable="true">
            <div class="task-card-content">
              <span class="task-card-text">${escapeHtml(task.text)}</span>
            </div>
            <button class="delete-task" type="button" aria-label="Delete ${escapeHtml(
              task.text,
            )}">&times;</button>
          </li>
        `,
      )
      .join("");

    column.classList.toggle("has-tasks", statusTasks.length > 0);
    column.querySelector("[data-count]").textContent = statusTasks.length;
  });

  const completedCount = counts.done;
  const remainingCount = tasks.length - completedCount;
  progressCount.textContent = `${completedCount} of ${tasks.length}`;
  itemsLeft.textContent = `${remainingCount} ${remainingCount === 1 ? "task" : "tasks"} left`;
  itemsInProgress.textContent = `${counts.inprogress} in progress`;
  itemsDone.textContent = `${completedCount} done`;
  clearCompletedButton.disabled = completedCount === 0;
}

function moveTask(id, status) {
  if (!STATUSES.includes(status)) {
    return;
  }

  const task = tasks.find((entry) => entry.id === id);
  if (!task || task.status === status) {
    return;
  }

  saveTaskChange({ action: "move", id, status });
}

function setTheme(theme) {
  document.body.dataset.theme = theme;
  const isDark = theme === "dark";
  themeToggle.setAttribute(
    "aria-label",
    `Switch to ${isDark ? "light" : "dark"} mode`,
  );
  localStorage.setItem(THEME_KEY, theme);
}

taskForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const text = taskInput.value.trim();
  if (!text) {
    taskInput.focus();
    return;
  }

  const task = {
    id: crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    text,
    status: "todo",
  };
  if (await saveTaskChange({ action: "add", task })) {
    if (taskInput.value.trim() === text) {
      taskInput.value = "";
    }
    taskInput.focus();
  }
});

board.addEventListener("click", (event) => {
  if (!event.target.matches(".delete-task")) {
    return;
  }

  const card = event.target.closest(".task-card");
  saveTaskChange({ action: "delete", id: card.dataset.id });
});

board.addEventListener("dragstart", (event) => {
  const card = event.target.closest(".task-card");
  if (!card) {
    return;
  }

  event.dataTransfer.setData("text/plain", card.dataset.id);
  event.dataTransfer.effectAllowed = "move";
  requestAnimationFrame(() => card.classList.add("is-dragging"));
});

board.addEventListener("dragend", (event) => {
  const card = event.target.closest(".task-card");
  if (card) {
    card.classList.remove("is-dragging");
  }
  board.querySelectorAll(".drag-over").forEach((column) => column.classList.remove("drag-over"));
});

board.addEventListener("dragover", (event) => {
  const column = event.target.closest(".board-column");
  if (!column) {
    return;
  }

  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  column.classList.add("drag-over");
});

board.addEventListener("dragleave", (event) => {
  const column = event.target.closest(".board-column");
  if (column && !column.contains(event.relatedTarget)) {
    column.classList.remove("drag-over");
  }
});

board.addEventListener("drop", (event) => {
  const column = event.target.closest(".board-column");
  if (!column) {
    return;
  }

  event.preventDefault();
  moveTask(event.dataTransfer.getData("text/plain"), column.dataset.status);
  column.classList.remove("drag-over");
});

themeToggle.addEventListener("click", () => {
  const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
  setTheme(nextTheme);
});

clearCompletedButton.addEventListener("click", () => {
  saveTaskChange({ action: "clearCompleted" });
});

todayDate.dateTime = new Date().toISOString().slice(0, 10);
todayDate.textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
}).format(new Date());

setTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
initializeSession();
