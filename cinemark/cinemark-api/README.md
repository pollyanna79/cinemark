# Cinemark API

## Neon configuration

1. In the Neon console, select the `production` branch and copy its pooled PostgreSQL connection string from **Connect**.
2. Set it as `DATABASE_URL` in `cinemark-api/.env` for local development:

   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
   ```

3. Keep `.env` private and configure `DATABASE_URL` in the existing Vercel project for Production, Preview, and Development as needed. Do not prefix this secret with `VITE_`.
4. The Vercel project can keep its current Root Directory, `cinemark/cinemark-app`. Vercel rewrites `/api/*` to one serverless function that runs the Express routes on the same domain.
5. To run locally, install dependencies and start the API:

   ```sh
   npm install
   npm run dev
   ```

The frontend calls `/api` on the same domain. For local development, the Vite server proxies `/api` to the Express API on port 3000.

## Updating the database schema

Before deploying the seat scheduling API, run `migrations/20261227_add_seat_scheduling_columns.sql` in the Neon SQL Editor. It adds the appointment columns used when loading seats and confirming reservations, and initializes existing tickets from their session date and time.

To allow the same seat to be booked for different appointment times, also run `migrations/20261027_allow_seat_rebooking.sql` if it has not already been applied.

## Verifying the deployed API

Open `/api/health` on the deployed site. A healthy response is `{"status":"ok","database":"connected"}`. A `503` means the deployed API cannot connect to PostgreSQL; check that `DATABASE_URL` is saved for the Production environment in Vercel, then redeploy.

Check `/api/assentos/sala/:id?sessao_id=:sessao_id` to verify seat loading. Check `/api/filmes` for the film list. If an endpoint returns `500`, check the Vercel runtime logs for the PostgreSQL error. The local Neon connection and `/filmes` query can be tested with `npm run dev` in `cinemark-api`.
