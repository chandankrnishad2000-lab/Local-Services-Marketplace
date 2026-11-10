# Local Services Marketplace

Full-stack marketplace where customers book local services and providers manage listings, availability, and payouts. Built with Next.js, MongoDB, Express, and session-based auth.

## Features
- Role-based auth (customer, provider, admin)
- Listings, search, and booking flow
- Listing moderation: new listings start `PENDING` and are approved by an admin
- Secure email OTP login (SMTP configurable)
- Google/Apple OAuth (configurable)
- Razorpay Checkout for customer bookings, with payment signatures verified by the backend
- Stripe Connect onboarding for provider payouts
- Tips and platform fee support
- Reviews, reports, and messaging
- Contact form submissions saved to MongoDB and readable from the admin dashboard
- Admin moderation dashboard (approve/pause/reject listings, resolve reports, manage users, read contact messages)

## Tech Stack
- Next.js (App Router, TypeScript)
- Node.js + Express + MongoDB (Mongoose)
- Tailwind CSS + Bootstrap
- express-session (MongoStore)

## Setup
1. Start MongoDB:
   - Local install, or `mongod --dbpath ...`
2. Backend:
   - `cd backend`
   - `cp .env.example .env`
   - Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env` to enable customer checkout
   - `npm install`
   - `npm run seed` (creates admin user + sample listings)
   - `npm start` (serves http://localhost:8000)
3. Frontend:
   - `cp .env.example .env`
   - `npm install`
   - `npm run dev` (starts both the frontend at http://localhost:3000 and the API at http://localhost:8000)

`npm run dev:frontend` starts only the Next.js site. Authentication, registration, bookings, and OTP require the API, so use `npm run dev` for normal local development.

Admin user (created by seed):
- Email: admin@localservices.test
- Password: Admin123!

## Environment
See `.env.example` files in both `/` and `/backend` for all required values.

## Scripts
- `npm run dev` - local dev server
- `npm run build` - production build
- `npm run start` - run production server
- `npm run dev:all` - run backend + frontend together
- Backend: `cd backend && npm start` / `npm run dev` / `npm run seed` / `npm test`

## Tests
Backend API tests run against an in-memory MongoDB (no local DB required):
- `cd backend && npm test`

## Deploy on Railway (Frontend + Node API)
This project deploys as two Railway services from the same repo. Each service uses its own `railway.json` (repo root for the frontend, `backend/railway.json` for the API).

### 1) Backend service (Node + MongoDB)
- **Root directory:** `backend`
- **Build command:** `npm install`
- **Start command:** `npm start`
- **Healthcheck:** `/api/health`
- **Environment variables:**
   - `MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>/local-services`
   - `SESSION_SECRET=<random-string>`
   - `FRONTEND_ORIGIN=https://<your-frontend-domain>`
   - `APP_BASE_URL=https://<your-frontend-domain>`
   - `BACKEND_BASE_URL=https://<your-backend-domain>`
   - `NODE_ENV=production` (sets `SameSite=None; Secure` cookies)
   - For email OTP: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, and `OTP_SECRET`
   - Optional: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` for Stripe Connect and legacy Stripe endpoints
   - For customer checkout: `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (keep the secret on the backend only)

### 2) Frontend service (Next.js)
- **Root directory:** `/`
- **Build command:** `npm install && npm run build`
- **Start command:** `npm run start -- -p $PORT`
- **Environment variables:**
   - `NEXT_PUBLIC_API_BASE_URL=https://<your-backend-domain>`

### 3) MongoDB
Use the Railway MongoDB plugin or MongoDB Atlas, then point the backend's `MONGODB_URI` at it.

After deploy, update both services with the final Railway URLs.

## Notes
- Customer booking payments use Razorpay Checkout and are marked paid only after the backend verifies the signature and confirms the payment is captured. Razorpay keys are required for checkout.
- Stripe Connect remains available for provider payout onboarding; it is separate from customer booking payments.
- Email OTP requires the SMTP settings in `backend/.env.example`; codes are not exposed by the API.
- New listings are created as `PENDING` and only appear publicly after an admin approves them.
