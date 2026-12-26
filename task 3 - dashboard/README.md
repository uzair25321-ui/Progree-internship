# Task Dashboard

A responsive full-stack task dashboard built with HTML, CSS, vanilla JavaScript, Express, and SQLite.

## Folder structure

```text
task 3/
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js
├── package.json
├── server.js
└── README.md
```

The SQLite database (`tasks.db`) is created automatically on first start.

## Run locally

Requires Node.js 18 or newer and npm.

From the project folder:

```powershell
cd "e:\portfolio\Intership\task 3"
npm install
npm start
```

Open http://localhost:3000.

For development with automatic Node.js restarts:

```powershell
npm run dev
```

## API

- `GET /api/tasks`
- `GET /api/tasks/:id`
- `POST /api/tasks`
- `PUT /api/tasks/:id`
- `DELETE /api/tasks/:id`

List requests support `search`, `status`, `priority`, and `sort=due_asc|due_desc` query parameters.
Due dates are stored with both date and time in `YYYY-MM-DDTHH:mm` format. Created dates use local date/time in `YYYY-MM-DDTHH:mm:ss` format.
The dashboard listens for live task changes through `/api/tasks-stream` and refreshes automatically after tasks are created, edited, or deleted in another open tab or client.
Tasks whose due date/time has passed are automatically changed to `Done` (including on startup and approximately every 15 seconds), and open dashboards receive the update through live events.
