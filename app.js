const STORAGE_KEY = "taskly-tasks";

const taskForm = document.querySelector("#taskForm");
const taskInput = document.querySelector("#taskInput");
const taskList = document.querySelector("#taskList");
const filters = document.querySelectorAll(".filter");
const clearCompletedButton = document.querySelector("#clearCompleted");
const itemsLeft = document.querySelector("#itemsLeft");
const progressCount = document.querySelector("#progressCount");
const progressBar = document.querySelector("#progressBar");

let tasks = loadTasks();
let activeFilter = "all";

function loadTasks() {
  try {
    const savedTasks = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(savedTasks) ? savedTasks : [];
  } catch {
    return [];
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function getVisibleTasks() {
  if (activeFilter === "active") {
    return tasks.filter((task) => !task.completed);
  }
  if (activeFilter === "completed") {
    return tasks.filter((task) => task.completed);
  }
  return tasks;
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value;
  return element.innerHTML;
}

function render() {
  const visibleTasks = getVisibleTasks();

  if (visibleTasks.length === 0) {
    const messages = {
      all: ["Nothing here yet", "Add your first task above."],
      active: ["You're all caught up", "No active tasks remain."],
      completed: ["No completed tasks", "Finished tasks will appear here."],
    };
    const [title, message] = messages[activeFilter];

    taskList.innerHTML = `
      <li class="empty-state">
        <div>
          <strong>${title}</strong>
          <span>${message}</span>
        </div>
      </li>
    `;
  } else {
    taskList.innerHTML = visibleTasks
      .map(
        (task) => `
          <li class="task-item${task.completed ? " completed" : ""}" data-id="${task.id}">
            <input class="task-check" type="checkbox" ${
              task.completed ? "checked" : ""
            } aria-label="Mark ${escapeHtml(task.text)} as ${
              task.completed ? "active" : "completed"
            }" />
            <span class="task-text">${escapeHtml(task.text)}</span>
            <button class="delete-task" type="button" aria-label="Delete ${escapeHtml(
              task.text,
            )}">&times;</button>
          </li>
        `,
      )
      .join("");
  }

  const completedCount = tasks.filter((task) => task.completed).length;
  const activeCount = tasks.length - completedCount;
  const progress = tasks.length === 0 ? 0 : (completedCount / tasks.length) * 100;

  itemsLeft.textContent = `${activeCount} ${activeCount === 1 ? "task" : "tasks"} left`;
  progressCount.textContent = `${completedCount} / ${tasks.length}`;
  progressBar.style.width = `${progress}%`;
  clearCompletedButton.disabled = completedCount === 0;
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
    completed: false,
  });

  taskInput.value = "";
  saveTasks();
  render();
  taskInput.focus();
});

taskList.addEventListener("change", (event) => {
  if (!event.target.matches(".task-check")) {
    return;
  }

  const item = event.target.closest(".task-item");
  const task = tasks.find((entry) => entry.id === item.dataset.id);
  if (task) {
    task.completed = event.target.checked;
    saveTasks();
    render();
  }
});

taskList.addEventListener("click", (event) => {
  if (!event.target.matches(".delete-task")) {
    return;
  }

  const item = event.target.closest(".task-item");
  tasks = tasks.filter((task) => task.id !== item.dataset.id);
  saveTasks();
  render();
});

filters.forEach((filterButton) => {
  filterButton.addEventListener("click", () => {
    activeFilter = filterButton.dataset.filter;
    filters.forEach((button) => button.classList.remove("active"));
    filterButton.classList.add("active");
    render();
  });
});

clearCompletedButton.addEventListener("click", () => {
  tasks = tasks.filter((task) => !task.completed);
  saveTasks();
  render();
});

render();
