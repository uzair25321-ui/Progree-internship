const state = { tasks: [] };

const els = {
  taskList: document.querySelector('#taskList'),
  loading: document.querySelector('#loadingState'),
  error: document.querySelector('#errorState'),
  empty: document.querySelector('#emptyState'),
  search: document.querySelector('#searchInput'),
  status: document.querySelector('#statusFilter'),
  priority: document.querySelector('#priorityFilter'),
  sort: document.querySelector('#sortSelect'),
  modal: document.querySelector('#taskModal'),
  form: document.querySelector('#taskForm'),
  formError: document.querySelector('#formError'),
  toast: document.querySelector('#toast')
};

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers
  });
  if (!response.ok) {
    let message = 'Something went wrong.';
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

function formatDate(value) {
  if (!value) return 'No due date';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function priorityClass(priority) {
  return `priority-${priority.toLowerCase()}`;
}

function statusClass(status) {
  return status === 'Done' ? 'done' : status === 'In progress' ? 'progress' : '';
}

function svgIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shapes = {
    clock: [['circle', { cx: 12, cy: 12, r: 8 }], ['path', { d: 'M12 8v5l3 2' }]],
    edit: [['path', { d: 'M4 20l4-.8L18.5 8.7a2 2 0 0 0-2.8-2.8L5.2 16.4 4 20z' }], ['path', { d: 'M14.5 7l2.8 2.8' }]],
    delete: [['path', { d: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5' }]]
  };
  for (const [tagName, attributes] of shapes[name]) {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', tagName);
    Object.entries(attributes).forEach(([key, value]) => shape.setAttribute(key, value));
    svg.appendChild(shape);
  }
  return svg;
}

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text == null ? '' : String(text);
  return element;
}

function render(tasks) {
  els.loading.hidden = true;
  els.empty.hidden = tasks.length > 0;
  els.taskList.replaceChildren();
  tasks.forEach(task => {
    const article = document.createElement('article');
    article.className = 'task-item';

    const main = document.createElement('div');
    main.className = 'task-main';
    main.appendChild(textElement('h3', '', task.title));
    if (task.description) main.appendChild(textElement('p', '', task.description));

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    meta.appendChild(textElement('span', `badge ${statusClass(task.status)}`, task.status));
    meta.appendChild(textElement('span', `badge ${priorityClass(task.priority)}`, `${task.priority} priority`));
    const due = document.createElement('span');
    due.className = 'task-due';
    due.appendChild(svgIcon('clock'));
    due.appendChild(document.createTextNode(formatDate(task.due_date)));
    meta.appendChild(due);
    if (task.created_date) {
      const created = document.createElement('span');
      created.className = 'task-created';
      created.textContent = `Created ${formatDate(task.created_date)}`;
      meta.appendChild(created);
    }
    main.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    const edit = document.createElement('button');
    edit.className = 'icon-button edit-button';
    edit.type = 'button';
    edit.dataset.id = task.id;
    edit.setAttribute('aria-label', `Edit ${task.title}`);
    edit.appendChild(svgIcon('edit'));
    const remove = document.createElement('button');
    remove.className = 'icon-button delete-button';
    remove.type = 'button';
    remove.dataset.id = task.id;
    remove.setAttribute('aria-label', `Delete ${task.title}`);
    remove.appendChild(svgIcon('delete'));
    actions.append(edit, remove);

    article.append(main, actions);
    els.taskList.appendChild(article);
  });
}

function updateSummary(tasks) {
  document.querySelector('#totalCount').textContent = tasks.length;
  document.querySelector('#pendingCount').textContent = tasks.filter(task => task.status !== 'Done').length;
  document.querySelector('#completedCount').textContent = tasks.filter(task => task.status === 'Done').length;
}

async function loadTasks() {
  els.loading.hidden = false;
  els.error.hidden = true;
  els.empty.hidden = true;
  const params = new URLSearchParams();
  if (els.search.value.trim()) params.set('search', els.search.value.trim());
  if (els.status.value) params.set('status', els.status.value);
  if (els.priority.value) params.set('priority', els.priority.value);
  params.set('sort', els.sort.value);
  try {
    const [filteredTasks, allTasks] = await Promise.all([
      api(`/api/tasks?${params}`),
      api('/api/tasks')
    ]);
    state.tasks = filteredTasks;
    updateSummary(allTasks);
    render(filteredTasks);
  } catch (error) {
    els.loading.hidden = true;
    els.error.hidden = false;
    els.error.textContent = error.message;
  }
}

function openModal(task = null) {
  els.form.reset();
  els.formError.hidden = true;
  document.querySelector('#taskId').value = task?.id || '';
  document.querySelector('#modalTitle').textContent = task ? 'Edit task' : 'Add task';
  document.querySelector('#title').value = task?.title || '';
  document.querySelector('#description').value = task?.description || '';
  document.querySelector('#status').value = task?.status || 'To do';
  document.querySelector('#priority').value = task?.priority || 'Medium';
  document.querySelector('#dueDate').value = task?.due_date || '';
  els.modal.hidden = false;
  document.querySelector('#title').focus();
}

function closeModal() { els.modal.hidden = true; }

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

document.querySelector('#openCreate').addEventListener('click', () => openModal());
document.querySelector('#sidebarAdd').addEventListener('click', () => openModal());
document.querySelectorAll('[data-close-modal]').forEach(element => element.addEventListener('click', closeModal));
els.form.addEventListener('submit', async event => {
  event.preventDefault();
  els.formError.hidden = true;
  const id = document.querySelector('#taskId').value;
  const payload = {
    title: document.querySelector('#title').value,
    description: document.querySelector('#description').value,
    status: document.querySelector('#status').value,
    priority: document.querySelector('#priority').value,
    due_date: document.querySelector('#dueDate').value
  };
  const saveButton = document.querySelector('#saveButton');
  saveButton.disabled = true;
  try {
    await api(id ? `/api/tasks/${id}` : '/api/tasks', { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    closeModal();
    showToast(id ? 'Task updated successfully.' : 'Task created successfully.');
    await loadTasks();
  } catch (error) {
    els.formError.textContent = error.message;
    els.formError.hidden = false;
  } finally {
    saveButton.disabled = false;
  }
});

els.taskList.addEventListener('click', async event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  const id = Number(button.dataset.id);
  if (button.classList.contains('edit-button')) {
    openModal(state.tasks.find(task => task.id === id));
  } else if (button.classList.contains('delete-button')) {
    const task = state.tasks.find(item => item.id === id);
    openDeleteModal(id, task?.title || 'this task');
  }
});

const deleteModal = document.querySelector('#deleteModal');
const deleteMessage = document.querySelector('#deleteMessage');
let pendingDeleteId = null;

function openDeleteModal(id, title) {
  pendingDeleteId = id;
  deleteMessage.textContent = `“${title}” will be permanently deleted.`;
  deleteModal.hidden = false;
  document.querySelector('#confirmDelete').focus();
}

function closeDeleteModal() {
  deleteModal.hidden = true;
  pendingDeleteId = null;
}

document.querySelectorAll('[data-close-delete]').forEach(element => element.addEventListener('click', closeDeleteModal));
document.querySelector('#confirmDelete').addEventListener('click', async () => {
  if (!pendingDeleteId) return;
  const id = pendingDeleteId;
  document.querySelector('#confirmDelete').disabled = true;
  try {
    await api(`/api/tasks/${id}`, { method: 'DELETE' });
    closeDeleteModal();
    showToast('Task deleted successfully.');
    await loadTasks();
  } catch (error) {
    showToast(error.message);
  } finally {
    document.querySelector('#confirmDelete').disabled = false;
  }
});

let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadTasks, 250);
});
els.status.addEventListener('change', loadTasks);
els.priority.addEventListener('change', loadTasks);
els.sort.addEventListener('change', loadTasks);

const sidebar = document.querySelector('#sidebar');
const overlay = document.querySelector('#sidebarOverlay');
function closeMenu() { sidebar.classList.remove('open'); overlay.classList.remove('open'); }
document.querySelector('#menuButton').addEventListener('click', () => { sidebar.classList.add('open'); overlay.classList.add('open'); });
overlay.addEventListener('click', closeMenu);

const taskEvents = new EventSource('/api/tasks-stream');
const liveStatus = document.querySelector('#liveStatus');
const liveStatusText = document.querySelector('#liveStatusText');
taskEvents.addEventListener('connected', () => {
  liveStatus.classList.add('connected');
  liveStatusText.textContent = 'Live';
});
taskEvents.addEventListener('tasks-changed', () => {
  liveStatusText.textContent = 'Updating...';
  loadTasks();
  requestAnimationFrame(() => { liveStatusText.textContent = 'Live'; });
});
taskEvents.onerror = () => {
  liveStatus.classList.remove('connected');
  liveStatusText.textContent = 'Reconnecting...';
};

loadTasks();
