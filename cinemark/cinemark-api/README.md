# Cinemark API

## Neon configuration

1. In the Neon console, select the `production` branch and copy its pooled PostgreSQL connection string from **Connect**.
2. Set it as `DATABASE_URL` in `cinemark-api/.env` for local development:

   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
   ```

3. Keep `.env` private and configure the same `DATABASE_URL` as an environment variable in the API hosting service.
4. Install dependencies and start the API:

   ```sh
   npm install
   npm run dev
   ```

The API uses PostgreSQL placeholders and the `pg` driver. The frontend should point `VITE_API_URL` to this API's base URL.
