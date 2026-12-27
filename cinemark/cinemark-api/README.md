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

## Sessions and reservations

The API uses the existing Neon schema: `sessoes.dia` and `sessoes.horario_inicio` define each showtime, while `ingressos` stores the reserved seats. No schema migration is required. Future showtimes appear first, but past showtimes also allow booking of seats that are still available. The API serializes reservations for the same film, date, and time and returns a conflict if any selected seat was already reserved.

## Verifying the deployed API

Open `/api/health` on the deployed site. A healthy response is `{"status":"ok","database":"connected"}`. A `503` means the deployed API cannot connect to PostgreSQL; check that `DATABASE_URL` is saved for the Production environment in Vercel, then redeploy.

Check `/api/filmes` for the film list, `/api/filmes/:id/sessoes` for the available showtimes, and `/api/assentos/sala/:id?sessao_id=:sessao_id` for seat availability. If an endpoint returns `500`, check the Vercel runtime logs for the PostgreSQL error. The local Neon connection and `/filmes` query can be tested with `npm run dev` in `cinemark-api`.
