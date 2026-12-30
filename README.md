# Vendor Invoice Clearance

Standalone trial app for **Raj Engineering Services** (GSTIN `24AHMPP4071B1ZJ`) covering multi-stage vendor invoice verification, unique GRN lifecycle, and payment readiness.

Tech: Next.js 15.5.9, React 19.1, PGlite / Postgres (`pg`), tesseract.js, pdfjs, ExcelJS.

## Trial login

This private trial uses a shared honor-system staff picker. Grok Bot sign-in decides who can open the published app. After that, any invited person can choose any staff account (Avinaash / Store / User / QC / Purchaser / Manager / Accounts), including Admin. Staff roles organize the invoice workflow for the trial; they are not bound to a Cursor identity. Admin can preview any role.

On a local or self-hosted run, leave `CURSOR_APP_ID` unset. The app then uses the simulated viewer in `cursor/identity.dev.ts`.

## Workflow

Store → User → QC → Purchaser → Manager → Accounts → Cleared for Payment.

- Store sees rates and the original PDF.
- User and QC see a price-free card and printable slip. Rates and PDFs are stripped on the server.
- Payment due date = Store Receipt / GRN Date + payment terms.
- Unique GRN `GRN/26-27/0001` is generated on Store log, registered on Accounts clearance, and permanently cancelled on rejection.

## Requirements

- Node.js 22
- npm
- Optional: Postgres 14+ for durable self-hosted data
- Optional for faster OCR: `tesseract` and `pdftoppm` (from `poppler-utils`). If they are missing, the app falls back to `tesseract.js` and `pdfjs`.

## Environment variables

Copy the placeholder file and edit it. Do not commit real secrets.

```bash
cp .env.example .env.local
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres URL. Leave empty for local PGlite in `.pglite/`. |
| `DATABASE_URL_UNPOOLED` | Optional direct Postgres URL for migrations. Defaults to `DATABASE_URL`. |
| `PGLITE_DATA_DIR` | Optional PGlite directory. Development default is `.pglite`. |
| `CURSOR_APP_ID` | Set by Grok Build hosting. Leave empty locally and on a self-hosted server. |
| `CURSOR_APP_IDENTITY_ISSUER` | Optional identity issuer override. |

`npm run build` and `npm start` load env from the process environment. Next.js also reads `.env.local` during `next dev`, `next build`, and `next start`.

## Local install and run

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Production-style local run:

```bash
npm install
npm run build
npm start
```

- `npm run dev` starts the Next.js dev server.
- `npm run build` applies Postgres migrations when `DATABASE_URL` is set, then builds the app.
- `npm start` serves the production build.
- `npm test` runs the Vitest suite.

Local data uses PGlite in `.pglite/` when `DATABASE_URL` is empty. Published hosting uses Postgres via `DATABASE_URL`.

Scanned sample invoice PDFs used by OCR tests are vendor documents and are not stored in this public repository. `src/lib/seed.ts` still loads demo invoices if those files are absent. The OCR fixture tests in `tests/ocr.test.ts` need the original PDFs under `tests/fixtures/` to pass.

## Self-host on Ubuntu with Node 22 and Postgres

These steps assume Ubuntu 22.04 or 24.04 and a dedicated app user.

### 1. Install Node.js 22

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v
npm -v
```

`node -v` should report v22.x.

Optional OCR helpers:

```bash
sudo apt-get install -y tesseract-ocr poppler-utils
```

### 2. Install Postgres and create the database

```bash
sudo apt-get install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql

sudo -u postgres psql <<'SQL'
CREATE USER invoice_clearance WITH PASSWORD 'change-me';
CREATE DATABASE invoice_clearance OWNER invoice_clearance;
SQL
```

Replace `change-me` with a strong password. Keep Postgres on localhost unless you have a separate database host.

### 3. Install the app

```bash
sudo mkdir -p /opt/invoice-clearance
sudo chown "$USER":"$USER" /opt/invoice-clearance
git clone https://github.com/avinaash-pal/Invoice-Clearance.git /opt/invoice-clearance
cd /opt/invoice-clearance
npm install
```

Create `/opt/invoice-clearance/.env.local`:

```bash
DATABASE_URL=postgres://invoice_clearance:change-me@127.0.0.1:5432/invoice_clearance
```

Use the same password you set in Postgres. Do not set `CURSOR_APP_ID` on a self-hosted server.

### 4. Build and start

```bash
cd /opt/invoice-clearance
npm run build
npm start
```

The app listens on port 3000. `npm run build` creates the schema on first run when `DATABASE_URL` is set.

### 5. Keep it running with systemd

```bash
sudo tee /etc/systemd/system/invoice-clearance.service >/dev/null <<'EOF'
[Unit]
Description=Vendor Invoice Clearance
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/opt/invoice-clearance
Environment=NODE_ENV=production
Environment=PORT=3000
EnvironmentFile=/opt/invoice-clearance/.env.local
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo chown -R www-data:www-data /opt/invoice-clearance
sudo systemctl daemon-reload
sudo systemctl enable --now invoice-clearance
sudo systemctl status invoice-clearance
```

Put Nginx or Caddy in front if you want HTTPS on ports 80/443, and proxy to `127.0.0.1:3000`.

### 6. Update a running server

```bash
cd /opt/invoice-clearance
sudo systemctl stop invoice-clearance
sudo -u www-data git pull
sudo -u www-data npm install
sudo -u www-data npm run build
sudo systemctl start invoice-clearance
```
