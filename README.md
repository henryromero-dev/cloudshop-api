# cloudshop-api

REST API of the Baddies e-commerce: NestJS 12, PostgreSQL 17 (Docker) and Drizzle ORM.

```bash
npm install
npm run db:up       # PostgreSQL on localhost:5433
npm run db:setup    # migrations + seed (admin / admin123)
npm run start:dev   # http://localhost:3100/api  (Swagger at /api/docs)
npm test && npm run test:e2e
```

Architecture, conventions and the checkout/payment flow are documented in [INSTRUCTIONS.md](./INSTRUCTIONS.md).
The Angular storefront lives in `../cloudshop` and talks to this API (`http://localhost:3100/api` in development).
