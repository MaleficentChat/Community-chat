# Community Chat

A clean, standalone community chat application. This repository does not depend on the older Maleficent Chat codebase.

## Included

- Responsive login and registration
- Username or email login
- One simple shared Main Chat room
- Send and view messages stored in PostgreSQL
- A People side panel with online, all-member, and offline tabs
- Member search and live online-presence indicators
- Automatic presence heartbeats while signed in
- Automatic message refresh while the chat is open
- Scrypt password hashing and server-side PostgreSQL sessions
- HTTP-only, SameSite cookies and basic rate limiting
- Health endpoint at `/api/health`

There are no age-gate or age-verification screens in this app.

## Requirements

- Node.js 20+
- PostgreSQL

## Local setup

1. Install dependencies: `npm install`
2. Create a PostgreSQL database.
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and a long random `SESSION_SECRET`.
4. Start the app: `npm start`
5. Open `http://localhost:3000`

The server creates the users, messages, and session tables automatically on startup.

## API

- `POST /api/auth/register` — create an account
- `POST /api/auth/login` — log in
- `GET /api/auth/me` — restore the current session
- `POST /api/auth/logout` — log out
- `GET /api/chat/messages` — load the latest 60 messages (login required)
- `POST /api/chat/messages` — send a message (login required)
- `GET /api/people` — list members and online status (login required)
- `POST /api/presence/heartbeat` — update the signed-in member's online presence

Messages are limited to 1000 characters.

## Deploying to Render

Create a Web Service connected to this repository.

- Build command: `npm install`
- Start command: `npm start`
- Add a PostgreSQL database and set `DATABASE_URL` to its connection string.
- Set `SESSION_SECRET` to a long random secret.
- Set `NODE_ENV` to `production`.

Render supplies the `PORT` environment variable automatically.
