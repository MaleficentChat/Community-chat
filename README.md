# Community Chat

A clean, standalone community chat application foundation. This repository does not depend on the older Maleficent Chat codebase.

## Included

- Responsive login and registration interface
- Username or email login
- PostgreSQL user storage
- Scrypt password hashing
- Server-side PostgreSQL sessions
- HTTP-only, SameSite cookies
- Authentication rate limiting
- Health endpoint at `/api/health`

## Requirements

- Node.js 20+
- PostgreSQL

## Local setup

1. Install dependencies: `npm install`
2. Create a PostgreSQL database.
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and a long random `SESSION_SECRET`.
4. Start the app: `npm start`
5. Open `http://localhost:3000`

The server creates the users table and session table automatically on startup.

## Deploying to Render

Create a Web Service connected to this repository.

- Build command: `npm install`
- Start command: `npm start`
- Add a PostgreSQL database and set `DATABASE_URL` to its connection string.
- Set `SESSION_SECRET` to a long random secret.
- Set `NODE_ENV` to `production`.

Render supplies the `PORT` environment variable automatically.

## Next build stages

The authenticated landing state is intentionally a small placeholder. The next stages are the chat rooms and messaging API, then moderation/reporting and configurable filter management.