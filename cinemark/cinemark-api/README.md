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

Each film's `filmes.estreia` defines the booking window: customers can choose a date from the premiere through 30 days afterward. The selected session supplies the room and time; that time is combined with the chosen date to identify reserved seats. The seat map refreshes availability every five seconds and keeps the selected date visible after booking. Sessions are listed even when their scheduled date has passed, and seats can still be booked for any date inside the premiere window if they are available.

The Neon schema must include `ingressos.agenda` and `registro_clientes.dia_agendamento`, with the unique index `uc_sessao_assento_agenda` on `(sessao_id, assento_id, agenda)`. The existing migrations in `cinemark-api/migrations` define these changes and backfill existing tickets. Apply `20261227_add_seat_scheduling_columns.sql` before `20261027_allow_seat_rebooking.sql` because the latter depends on the new `agenda` column. Reservations are serialized for the same film, date, and time; an already reserved seat returns a conflict.

## Verifying the deployed API

Open `/api/health` on the deployed site. A healthy response is `{"status":"ok","database":"connected"}`. A `503` means the deployed API cannot connect to PostgreSQL; check that `DATABASE_URL` is saved for the Production environment in Vercel, then redeploy.

Check `/api/filmes` for the film list, `/api/filmes/:id/sessoes` for the sessions and booking-window dates, and `/api/assentos/sala/:id?sessao_id=:sessao_id&dia_agendamento=YYYY-MM-DD` for seat availability on a chosen date. Once the 30-day window has ended, booking returns `410` with `Data de estreia esgotada.` If an endpoint returns `500`, check the Vercel runtime logs for the PostgreSQL error. The local Neon connection and `/filmes` query can be tested with `npm run dev` in `cinemark-app`.
