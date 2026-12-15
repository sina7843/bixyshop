import { defineConfig } from 'drizzle-kit'

// Generating SQL needs no database. `npm run db:generate -w @bixyshop/api`
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://bixy:bixy@127.0.0.1:55441/bixy_test' },
})
