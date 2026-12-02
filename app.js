const STORAGE_KEY = "taskly-tasks";
const THEME_KEY = "taskly-theme";
const STATUSES = ["todo", "inprogress", "done"];

const taskForm = document.querySelector("#taskForm");
const taskInput = document.querySelector("#taskInput");
const board = document.querySelector(".board");
const clearCompletedButton = document.querySelector("#clearCompleted");
const itemsLeft = document.querySelector("#itemsLeft");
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
const accountStatus = document.querySelector("#accountStatus");
const sessionStatus = document.querySelector("#sessionStatus");
const taskWorkspace = document.querySelector("#taskWorkspace");
const activeUsername = document.querySelector("#activeUsername");
const signOut = document.querySelector("#signOut");
const importTasks = document.querySelector("#importTasks");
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
  storageStatus.textContent = "";
  taskWorkspace.hidden = true;
  accountPanel.hidden = false;
  accountStatus.textContent = message;
}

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

async function showBoard(username) {
  accountPanel.hidden = true;
  taskWorkspace.hidden = false;
  activeUsername.textContent = username;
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
    const { username } = await request("/api/session");
    sessionStatus.textContent = "";
    if (username) {
      await showBoard(username);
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
  accountStatus.textContent = "";
}

accountMode.addEventListener("click", () => setAccountMode(!creatingAccount));

accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (accountSubmit.disabled) return;
  accountSubmit.disabled = true;
  accountMode.disabled = true;
  accountStatus.textContent = "";
  try {
    const { username } = await request("/api/session", {
      action: creatingAccount ? "signup" : "login",
      username: usernameInput.value,
      password: passwordInput.value,
    });
    passwordInput.value = "";
    setAccountMode(false);
    await showBoard(username);
  } catch (error) {
    accountStatus.textContent = error.message;
  } finally {
    accountSubmit.disabled = false;
    accountMode.disabled = false;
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
  STATUSES.forEach((status) => {
    const statusTasks = tasks.filter((task) => task.status === status);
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

  const completedCount = tasks.filter((task) => task.status === "done").length;
  const remainingCount = tasks.length - completedCount;
  progressCount.textContent = `${completedCount} of ${tasks.length}`;
  itemsLeft.textContent = `${remainingCount} ${remainingCount === 1 ? "task" : "tasks"} left`;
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
