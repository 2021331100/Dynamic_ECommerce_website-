# Dynamic E-Commerce (Client + Dashboard + Server)

Full-stack commerce app with: customer storefront (Vite/React/Tailwind), admin dashboard (Vite/React/Recharts), and Node/Express/PostgreSQL API. Stripe handles payments; Cloudinary handles media; Nodemailer for emails.

## Contents
- Project layout
- Prerequisites
- Environment variables (server + client + dashboard)
- Install & run (dev)
- Build commands
- Key features
- API surface (high level)
- Payments (Stripe)
- Database schema notes
- Deployment notes
- Security & secrets
- Troubleshooting

## Project Layout
- `client/` — storefront app (React 19, Vite, Tailwind, Redux Toolkit)
- `dashboard/` — admin UI (React 19, Vite, Recharts, Redux Toolkit)
- `server/` — Express API, PostgreSQL, Stripe, Cloudinary, Nodemailer
- `.gitignore` — ignores envs, uploads, build artifacts

## Prerequisites
- Node.js 20+
- PostgreSQL 14+ (tested with 18)
- Stripe account + API keys
- Cloudinary account (cloud name, key, secret)
- SMTP app password (Gmail or provider of choice)

## Environment Variables
Copy each example file and fill in your own values. Never commit the copies.

```
cp server/config/config.env.example server/config/config.env
cp client/.env.example client/.env
cp dashboard/.env.example dashboard/.env
```

`VITE_*` values are built into the frontend, so set them in the hosting provider before building.

## Install & Run (dev)
### Server (Express + Postgres)
```
cd server
npm install
npm run migrate
ADMIN_NAME="Store Admin" ADMIN_EMAIL=you@example.com ADMIN_PASSWORD="a-long-password" npm run admin:create
npm run dev
```
- Runs on `PORT` (default 4000).
- `npm run migrate` creates or updates the tables from `server/migrations/`. Run it on every deploy, before the server starts.
- `npm run orders:expire` cancels unpaid orders older than `ORDER_EXPIRY_HOURS` (default 24). Run it hourly with your host's scheduler.
- `/health` reports that the process is up; `/ready` also checks the database.
- `TEST_DATABASE_URL=postgres://.../store_test npm test` runs the API tests. **They erase that database**, and refuse any whose name does not contain "test".

### Client (storefront)
```
cd client
npm install
npm run dev
```
Visit `http://localhost:5173`.

### Dashboard (admin)
```
cd dashboard
npm install
npm run dev
```
Visit `http://localhost:5174`.

## Build
- Client: `cd client && npm run build` → `dist/`
- Dashboard: `cd dashboard && npm run build`
- Server: `npm start` (no bundling; ensure env vars set)

## Key Features
- Products: list, view, filter (category, price range, rating, availability), AI search, pagination (12/page)
- Cart/Orders: place orders, shipping info capture, tax/shipping calculation
- Payments: Stripe PaymentIntent creation and signed webhook reconciliation; stock is checked/decremented on successful payment, and an out-of-stock payment is refunded.
- Media: Cloudinary upload support
- Auth: JWT-based auth with cookies
- Admin: product CRUD, order view, dashboard charts (sales, low stock), modals for create/update/view

## API Surface (high level)
- Auth: `/api/v1/auth` (login/register/profile etc.)
- Products: `/api/v1/product` (list with filters: category, price `min-max`, search, ratings, availability, page)
- Orders: `/api/v1/order` (place order, my orders, admin order management)
- Admin: `/api/v1/admin` (users and dashboard statistics)
- Payments: `/api/v1/payment/webhook` (Stripe webhook; uses `stripe-signature` header)

## Payments (Stripe)
- The store shows prices in BDT, so set `STRIPE_CURRENCY=bdt` and `STRIPE_AMOUNT_MULTIPLIER=1`. The server will not start without `STRIPE_CURRENCY`.
- To charge another currency, set it and use the exchange rate as the multiplier. The checkout page still shows BDT, so tell customers what they will be charged.
- Configure the Stripe webhook endpoint `<your-api-host>/api/v1/payment/webhook` with the `STRIPE_WEBHOOK_SECRET` signing secret. Subscribe to `payment_intent.succeeded`, `payment_intent.payment_failed`, and `payment_intent.canceled`. Test duplicate delivery, failed payments, and the out-of-stock refund path in Stripe test mode before enabling live payments.

## Database Notes
- Add schema changes as a new numbered file in `server/migrations/`; never edit one that has been applied.
- Deleting a product keeps it in past orders. Users with paid or open orders cannot be deleted.
- Stock is checked when an order is created and decremented in the successful-payment webhook. If stock is no longer available by the time payment succeeds, the webhook requests an idempotent refund.

## Deployment Notes
- Storefront & dashboard: deploy to Vercel/Netlify; set `VITE_API_URL` to your backend URL and `VITE_STRIPE_PUBLISHABLE_KEY`.
- Backend: use a long-running Node host (Render/Railway/Fly/AWS). If moving to Vercel serverless, remove `app.listen` and export the Express handler; adjust routes under `/api`.
- Set env vars in your hosting provider; never commit `.env`.

## Security & Secrets
- `.env` files are gitignored. Keep secrets out of commits.
- Rotate Stripe, Cloudinary, SMTP, JWT secrets if exposed.
- Use strong JWT secret and unique SMTP app password.

## Troubleshooting
- CORS: confirm `FRONTEND_URL` and `DASHBOARD_URL` match the running origins; both are allowed in `app.js`.
- Webhook 400: ensure raw body is preserved and `STRIPE_WEBHOOK_SECRET` matches; check the `stripe-signature` header.


## Before taking real payments

The code covers migrations, rate limits, order expiry, signed webhooks and refunds for sold-out stock, with API tests in CI. These steps need your accounts:

1. **Replace every key that was ever committed.** Old commits contain SMTP, Cloudinary, Gemini, Stripe and JWT secrets; deleting the file does not remove them from Git history.
2. In Stripe test mode, complete one successful, one declined and one refunded payment.
3. Set up database backups and test restoring one.
4. Schedule `npm run orders:expire`.
5. Rate limits are kept in memory, so they count per server process. Add a shared store (such as Redis) before running more than one.
6. Setting a paid order to "Cancelled" in the dashboard does not refund it or return its stock. Refund it in Stripe.
7. Set `VITE_SUPPORT_EMAIL` and replace the sample address and phone number on the Contact page.
