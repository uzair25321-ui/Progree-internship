const path = require('path');
const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const db = new Database(path.join(__dirname, 'tasks.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK(status IN ('To do', 'In progress', 'Done')),
    priority TEXT NOT NULL CHECK(priority IN ('Low', 'Medium', 'High')),
    due_date TEXT,
    created_date TEXT NOT NULL
  )
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '32kb' }));
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

const liveClients = new Set();

function broadcastTasksChanged() {
  for (const client of liveClients) {
    client.write('event: tasks-changed\ndata: {}\n\n');
  }
}

function completeExpiredTasks() {
  const now = localDateTime().slice(0, 16);
  const result = db.prepare(
    "UPDATE tasks SET status = 'Done' WHERE status != 'Done' AND due_date IS NOT NULL AND due_date <= ?"
  ).run(now);
  if (result.changes > 0) broadcastTasksChanged();
  return result.changes;
}

const STATUSES = ['To do', 'In progress', 'Done'];
const PRIORITIES = ['Low', 'Medium', 'High'];
const isoDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

function isValidDateTime(value) {
  if (!isoDateTime.test(value)) return false;
  const [datePart, timePart] = value.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);
  if (hour > 23 || minute > 59) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function localDateTime(now = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function validateTask(body, requireAll = true) {
  const errors = [];
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'title')) {
    if (!title || title.length > 120) errors.push('Title is required and must be 120 characters or fewer.');
  }
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'description')) {
    if (description.length > 2000) errors.push('Description must be 2000 characters or fewer.');
  }
  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'status')) {
    if (!STATUSES.includes(body.status)) errors.push('Status must be To do, In progress, or Done.');
  }
  if (requireAll || Object.prototype.hasOwnProperty.call(body, 'priority')) {
    if (!PRIORITIES.includes(body.priority)) errors.push('Priority must be Low, Medium, or High.');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'due_date')) {
    if (body.due_date !== '' && body.due_date !== null &&
        (typeof body.due_date !== 'string' || !isValidDateTime(body.due_date))) {
      errors.push('Due date must include a valid date and time, or be empty.');
    }
  }
  if (errors.length) {
    const error = new Error(errors.join(' '));
    error.status = 400;
    throw error;
  }
  const result = {
    title,
    description,
    status: body.status,
    priority: body.priority,
    due_date: body.due_date || null
  };
  if (!requireAll) {
    for (const key of Object.keys(body)) {
      if (Object.prototype.hasOwnProperty.call(result, key) || key === 'title' || key === 'description') {
        if (key === 'title') result.title = title;
        if (key === 'description') result.description = description;
        if (key === 'due_date') result.due_date = body.due_date || null;
      }
    }
  }
  return result;
}

function taskRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    due_date: row.due_date,
    created_date: row.created_date
  };
}

app.get('/api/tasks', (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const priority = typeof req.query.priority === 'string' ? req.query.priority : '';
    const clauses = [];
    const params = [];
    if (search) {
      clauses.push('(title LIKE ? OR description LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (status) {
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status filter.' });
      clauses.push('status = ?');
      params.push(status);
    }
    if (priority) {
      if (!PRIORITIES.includes(priority)) return res.status(400).json({ error: 'Invalid priority filter.' });
      clauses.push('priority = ?');
      params.push(priority);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const sort = req.query.sort === 'due_desc' ? 'DESC' : 'ASC';
    const tasks = db.prepare(
      `SELECT * FROM tasks ${where} ORDER BY (due_date IS NULL) ASC, due_date ${sort}, id DESC`
    ).all(...params).map(taskRow);
    res.json(tasks);
  } catch (error) { next(error); }
});

app.get('/api/tasks-stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  res.flushHeaders();
  res.write('event: connected\ndata: {}\n\n');
  liveClients.add(res);
  req.on('close', () => liveClients.delete(res));
});

app.get('/api/tasks/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid task id.' });
    const task = taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json(task);
  } catch (error) { next(error); }
});

app.post('/api/tasks', (req, res, next) => {
  try {
    const task = validateTask(req.body || {}, true);
    const createdDate = localDateTime();
    const result = db.prepare(
      'INSERT INTO tasks (title, description, status, priority, due_date, created_date) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(task.title, task.description, task.status, task.priority, task.due_date, createdDate);
    completeExpiredTasks();
    broadcastTasksChanged();
    res.status(201).json(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid)));
  } catch (error) { next(error); }
});

app.put('/api/tasks/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid task id.' });
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Task not found.' });
    const task = validateTask(req.body || {}, true);
    db.prepare(
      'UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ? WHERE id = ?'
    ).run(task.title, task.description, task.status, task.priority, task.due_date, id);
    completeExpiredTasks();
    broadcastTasksChanged();
    res.json(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
  } catch (error) { next(error); }
});

app.delete('/api/tasks/:id', (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid task id.' });
    const result = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    if (!result.changes) return res.status(404).json({ error: 'Task not found.' });
    broadcastTasksChanged();
    res.status(204).send();
  } catch (error) { next(error); }
});

app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error, req, res, next) => {
  console.error(error);
  const status = error.status || 500;
  res.status(status).json({ error: status === 500 ? 'Internal server error.' : error.message });
});

app.listen(PORT, () => {
  completeExpiredTasks();
  setInterval(completeExpiredTasks, 15 * 1000).unref();
  console.log(`Task Dashboard running at http://localhost:${PORT}`);
});
