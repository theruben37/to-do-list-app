const STORAGE_KEY = "taskly-tasks";
const THEME_KEY = "taskly-theme";
const STATUSES = ["todo", "inprogress", "done"];
const STATUS_LABELS = {
  todo: "To do",
  inprogress: "In progress",
  done: "Done",
};

const taskForm = document.querySelector("#taskForm");
const taskInput = document.querySelector("#taskInput");
const board = document.querySelector(".board");
const clearCompletedButton = document.querySelector("#clearCompleted");
const itemsLeft = document.querySelector("#itemsLeft");
const progressCount = document.querySelector("#progressCount");
const themeToggle = document.querySelector("#themeToggle");
const todayDate = document.querySelector("#todayDate");

let tasks = loadTasks();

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

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value;
  return element.innerHTML;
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
              <label class="sr-only" for="status-${escapeHtml(task.id)}">Move ${escapeHtml(
                task.text,
              )}</label>
              <select id="status-${escapeHtml(task.id)}" class="task-status" aria-label="Move ${escapeHtml(
                task.text,
              )}">
                ${STATUSES.map(
                  (option) =>
                    `<option value="${option}"${option === status ? " selected" : ""}>${STATUS_LABELS[option]}</option>`,
                ).join("")}
              </select>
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

  task.status = status;
  saveTasks();
  render();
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

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const text = taskInput.value.trim();
  if (!text) {
    taskInput.focus();
    return;
  }

  tasks.unshift({
    id: crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    text,
    status: "todo",
  });

  taskInput.value = "";
  saveTasks();
  render();
  taskInput.focus();
});

board.addEventListener("change", (event) => {
  if (!event.target.matches(".task-status")) {
    return;
  }

  const card = event.target.closest(".task-card");
  moveTask(card.dataset.id, event.target.value);
});

board.addEventListener("click", (event) => {
  if (!event.target.matches(".delete-task")) {
    return;
  }

  const card = event.target.closest(".task-card");
  tasks = tasks.filter((task) => task.id !== card.dataset.id);
  saveTasks();
  render();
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
  tasks = tasks.filter((task) => task.status !== "done");
  saveTasks();
  render();
});

todayDate.dateTime = new Date().toISOString().slice(0, 10);
todayDate.textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
}).format(new Date());

setTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");
render();
