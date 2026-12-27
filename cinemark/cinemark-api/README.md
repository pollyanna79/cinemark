# Cinemark API

## Neon configuration

1. In the Neon console, select the `production` branch and copy its pooled PostgreSQL connection string from **Connect**.
2. Set it as `DATABASE_URL` in `cinemark-api/.env` for local development:

   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
   ```

3. Keep `.env` private and configure `DATABASE_URL` in the **Vercel API project** for Production, Preview, and Development as needed.
4. In the Vercel API project settings, set **Root Directory** to `cinemark-api`. Vercel detects the Express app from `server.js`.
5. Install dependencies and start the API locally:

   ```sh
   npm install
   npm run dev
   ```

The API uses PostgreSQL placeholders and the `pg` driver. Set `VITE_API_URL` in the frontend's Vercel project to the API deployment's base URL, without a trailing slash. The default in `cinemark-app/src/services/api.js` is `https://cinemark-beta.vercel.app`.

## Verifying the deployed API

Open `/health` on the deployed API. A healthy response is `{"status":"ok","database":"connected"}`. A `503` means the deployed API cannot connect to PostgreSQL; check that `DATABASE_URL` is saved for the Production environment in Vercel, then redeploy the API.

If `/health` and `/filmes` both return `404`, verify that the Vercel API project's Root Directory is `cinemark-api` and redeploy. If `/health` succeeds but `/filmes` returns `500`, check the API runtime logs in Vercel for the PostgreSQL error. The local Neon connection and `/filmes` query can be tested with `npm run dev`.
