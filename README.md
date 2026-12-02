# Taskly

A calm, editorial-style to-do board built with vanilla HTML, CSS, and JavaScript.

## Features

- Organize tasks across To do, In progress, and Done
- Move tasks between columns with drag-and-drop
- Add and delete tasks, with SQLite storage to keep them between visits
- Create an account and sign in to a private task board
- Stay signed in for 30 days or until you sign out
- Open your account from the username button to see account details, view task
  history, or change your password. Creation dates are recorded for new accounts.
- Select a day in the task history calendar in your account panel. History records additions,
  status changes, and removals from the time this feature is installed.
- See task counts and completion progress at a glance
- Switch between light and dark themes
- Responsive layout for desktop and mobile

## Run locally

Start the app from this folder with Python. SQLite is included with Python.

```powershell
python server.py
```

Then visit `http://localhost:8000`.

The server creates `tasks.sqlite3` in the project folder. Create your own account
first if you're upgrading an existing board. The first account receives any tasks
from the previous shared SQLite board. If you have older tasks saved in your
browser, sign in and choose **Import browser tasks** at the same address where
those tasks were saved.

The server listens on localhost. People can switch accounts on this computer by
signing out. Access from other devices requires a separate deployment with HTTPS
and production hosting.
