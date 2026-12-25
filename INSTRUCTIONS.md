# cloudshop-api (Baddies) - AI Contributor Guide

## What this project is

The REST API behind the Baddies e-commerce (`../cloudshop`, Angular). It serves the public storefront (catalog, checkout, profile) and the back office (admin CRUD for categories, products and variants, customers, orders, dashboard).

Stack: **NestJS 12** (ESM, `module: nodenext`), TypeScript 6, **PostgreSQL 17** (Docker), **Drizzle ORM** + `pg`, `class-validator`, `@nestjs/jwt` + `bcryptjs`, `@nestjs/config` + `zod`, `@nestjs/throttler`, `@nestjs/swagger`, `helmet`, Vitest + supertest, oxlint.

---

## Run it

```bash
npm install
npm run db:up        # PostgreSQL in Docker, host port 5433 (5432 is often taken by a local Postgres)
npm run db:setup     # migrations + idempotent seed (admin / admin123, 16 products, customers, orders)
npm run start:dev    # http://localhost:3100/api  ·  Swagger: /api/docs  ·  health: /api/health
npm test             # unit tests (no database needed)
npm run test:e2e     # e2e against the real `baddies_test` database (needs `npm run db:up`)
npm run typecheck && npm run lint
```

Two databases are created by Docker: `baddies` (dev) and `baddies_test` (e2e; `test/global-setup.ts` drops and rebuilds it on every run and **refuses to touch a database whose name does not end in `_test`**).

Config comes from `.env` (dev), `.env.test` (e2e, selected by `NODE_ENV`), validated at boot by `src/config/env.ts` (zod). The app refuses to start on invalid config. `.env.example` documents every variable; real `.env*` files are git-ignored.

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | >= 32 chars; rotate to invalidate every session |
| `JWT_EXPIRES_IN` | access token lifetime (default `1d`) |
| `CORS_ORIGINS` | comma-separated allowed origins (default `http://localhost:4200`) |
| `BODY_LIMIT` | JSON body limit (default `1mb`; pictures are uploaded as files, never inside JSON) |
| `STORAGE_DIR` | folder on the server's own disk for uploaded pictures and order PDFs (default `./storage`, **mount a persistent volume on it in production**) |
| `MAX_UPLOAD_MB` | largest picture accepted (default 5) |
| `TRUST_PROXY` | number of reverse proxies in front of the API, so rate limiting sees real client IPs (default 0) |
| `SWAGGER_ENABLED` | expose `/api/docs` (off by default in production) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `ADMIN_EMAIL` | admin created by the seed **only if it does not exist**. In production `ADMIN_PASSWORD` and `CORS_ORIGINS` must be set explicitly (the app refuses to start with the defaults) |
| `FREE_SHIPPING_THRESHOLD`, `FLAT_SHIPPING_COST` | shipping policy in force until an admin saves one (see *Shipping by weight*). The currency is always USD (`STORE_CURRENCY` constant in `orders/domain/checkout.ts`) |
| `PAYPAL_ENV`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | PayPal REST credentials (sandbox or live). Blank = PayPal disabled |
| `BINANCE_PAY_API_KEY`, `BINANCE_PAY_API_SECRET`, `BINANCE_PAY_CURRENCY` (USDT), `BINANCE_PAY_BASE_URL` | Binance Pay merchant API. Blank key/secret = Binance Pay is not offered (`binanceEnabled: false` in the checkout config) |
| `BCV_RATES_URL` | where the bolívar rate for Pago Móvil is read from (default `https://bcv.justcarlux.dev/api/v1/rates`, answering `{ rates: { usd }, updatedAt }`) |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile bot check on `POST /api/auth/register` (port `CaptchaVerifier`, adapter `TurnstileCaptchaVerifier`). Set both or neither: blank = no check and the sign-up needs no token. When on, the browser sends `captchaToken` in the body; a missing or refused token answers `422 captcha_failed`, and an unreachable Cloudflare `503 captcha_unavailable` (fails closed). The public key reaches the storefront through `GET /api/auth/config`. Login is not checked. |
| `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Brevo transactional email (port `Mailer` in `modules/mail`, adapter `BrevoMailer`, Brevo's HTTPS API). Set the key and the sender together or neither: blank = nothing is sent. `MAIL_FROM_EMAIL` must be a verified sender in Brevo. Today it only tells the owner about each new storefront order: `OrderPlacementService.place` calls `OrderNotificationsService.tryNotify` after the transaction, not awaited, and it never throws (a failure is only logged). The recipient is the *Settings* address (`SettingsService.orderNotificationEmail()`); no address = no email. Orders created by hand in the back office do not send one. |
| `STOREFRONT_URL`, `PUBLIC_API_URL` | where Binance sends the customer back (`<STOREFRONT_URL>/checkout/binance?ref=...`), and the public address of this API for Binance payment notifications (optional) |

PayPal needs a real REST app from <https://developer.paypal.com> (sandbox first). Without credentials `paypalClientId` is `null` in the checkout config, the PayPal endpoints answer `503 payment_not_configured`, and the storefront falls back to "contact to pay".

---

## Architecture — modular monolith, hexagonal inside each module

```
src/
├── main.ts                    # bootstrap: helmet, CORS, body limit, /api prefix, Swagger, shutdown hooks
├── app.module.ts              # composition: config, throttler, global guard/filter/pipe, feature modules
├── config/                    # env schema + validation (zod)
├── common/
│   ├── auth/                  # roles, @Public() @Roles() @CurrentUser() (shared kernel)
│   ├── domain/                # Page, money (cents), Audit, UnitOfWork port, CustomerDetails
│   ├── errors/                # DomainError hierarchy + DomainErrorFilter (-> HTTP)
│   ├── infrastructure/        # SQL helpers (escapeLike)
│   └── presentation/          # PageQueryDto, CustomerDetailsDto
├── database/                  # schema.ts (ALL tables), Database service, UnitOfWork adapter, migrate.ts, seed/
├── health/
└── modules/
    ├── auth/                  # register, login, me, JWT + roles guards
    ├── reference-data/        # colors, sizes, genders
    ├── catalog/               # categories, products, variants, shop search, stock
    ├── customers/             # back-office customers
    ├── orders/                # admin orders + storefront checkout (quote, contact order, PayPal, Binance Pay, Pago Móvil)
    ├── profile/               # the signed-in customer's saved contact/shipping details
    ├── settings/              # store-wide parameters (key/value table `site_settings`), edited by the admin; other modules read them through `SettingsService`
    └── dashboard/             # admin stats
```

Each module has the same four layers:

```
modules/<name>/
├── domain/            # models, pure functions, and PORTS (plain abstract classes). No Nest decorators, no ORM.
├── application/       # services / use cases: orchestrate ports, enforce business rules, throw DomainErrors
├── infrastructure/    # ADAPTERS: drizzle-*.repository.ts, bcrypt/jwt/PayPal adapters
├── presentation/      # controllers + DTOs (class-validator). HTTP only: no business rules, no SQL
└── <name>.module.ts   # binds port -> adapter with { provide: Port, useClass: Adapter }
```

### Dependency rules

- `domain/` imports nothing from `application/`, `infrastructure/`, `presentation/`, Nest or Drizzle.
- `application/` depends on **ports** (domain), never on adapters, `Database`, schema tables or HTTP types.
- `infrastructure/` implements ports and is the only layer that knows Drizzle/SQL/`fetch`/bcrypt/JWT.
- `presentation/` calls application services (or a trivial port read when there is no logic) and shapes HTTP; it never touches the database.
- A module talks to another **only through ports the other module exports** (e.g. `OrdersModule` imports `CatalogModule` and uses `ProductRepository`, `CustomersModule` and uses `CustomerRepository`). Never import another module's `infrastructure/`.
- Ports are `abstract class`es (they double as DI tokens; no `Symbol`/`@Inject` ceremony). Use a `Symbol` token only for plain values (e.g. `CHECKOUT_POLICY`).

### File and naming conventions

`name.service.ts`, `name.controller.ts`, `name.dto.ts`, `name.repository.ts` (port, in `domain/`), `drizzle-name.repository.ts` (adapter), `name.module.ts`, `name.spec.ts` next to the file, `*.e2e-spec.ts` in `test/`.

---

## TypeScript / ESM rules (this scaffold is ESM)

- Every relative import ends in **`.js`** (`import { X } from './x.js'`) even though the file is `.ts`. Missing extensions fail at runtime.
- A type used in a **decorated signature** (controller/service constructor param, `@Body()`, `@CurrentUser()`) must be imported with **`import type`** *unless it is a class that Nest must resolve at runtime* (ports, services, DTO classes need a normal import so `emitDecoratorMetadata` can see them). TS error `TS1272` tells you when you got it wrong.
- DI uses constructor injection (`constructor(private readonly x: X) {}`); this is the Nest idiom and what `emitDecoratorMetadata` needs. Do not use property injection.
- No `any`. No `as` casts to silence errors without a comment explaining why they are safe.
- Const objects + type alias instead of `enum` (`OrderStatus`, `UserRole`, ...), so values serialize cleanly.
- Comments only when they explain a non-obvious WHY or an invariant, as JSDoc `/** */` on the thing they document.

---

## Data layer (Drizzle + PostgreSQL)

- The whole schema is one file: `src/database/schema.ts` (grouped identity / catalog / sales). drizzle-kit loads it without module resolution, so **it must not import other project files**.
- Change the schema -> `npm run db:generate` (creates a versioned SQL file in `drizzle/`) -> review the SQL -> `npm run db:migrate`. Commit the migration. Never edit an applied migration; never use `drizzle-kit push` outside throwaway databases.
- Money is `numeric(12,2)` read as `number` (`mode: 'number'`). Never do float arithmetic on money in the application: use `common/domain/money.ts` (`toCents`/`fromCents`/`roundMoney`). Percentages are `numeric(5,2)`.
- Integrity lives in the database too: FKs with explicit `onDelete`, unique indexes on `lower(username)`/`lower(email)`, `CHECK` constraints (stock >= 0, percentage ranges, quantity > 0). `DomainErrorFilter` turns Postgres `23505`/`23503`/`23514` into `409`/`409`/`422`.
- Repositories **always query through `this.database.client`**, never a cached connection. `client` returns the active transaction when one is running, so repositories join transactions transparently.
- Transactions: application code uses the `UnitOfWork` port (`unitOfWork.run(async () => { ... })`); repositories that need an internal multi-statement write call `database.transaction(...)` (nested calls reuse the outer one). Do not fire parallel queries (`Promise.all`) on `database.client`: inside a transaction they share one connection (`pg` is deprecating that).
- List endpoints use the two-step pattern: ids (filtered, ordered, paginated) first, then one hydration query (`loadAggregates`) for the aggregate. Keep it when adding filters.
- Stock is decremented atomically (`UPDATE ... SET stock = stock - n WHERE stock >= n RETURNING`) inside the order transaction; a failed line throws `InsufficientStockError` and rolls the whole order back. Never read-then-write stock.
- Seed (`npm run db:seed`) upserts reference data and the admin, and only inserts demo catalog/customers/orders into an **empty** catalog, so re-running never duplicates or overwrites data.
- Images are stored as `text` holding a URL (`/api/media/images/...` for uploaded ones). `data:` URIs are rejected by the `IsImageReference` validator.
- **Soft delete.** Categories, products, variants and customers are never physically deleted: orders, carts and pictures refer to them. They have `deleted_at`, every read filters it (`isNull(x.deletedAt)`), and the unique indexes on `code`, `sku` and `lower(email)` are **partial** (`WHERE deleted_at IS NULL`) so a retired value can be reused. When you add a query over these tables, filter `deleted_at` (and think about what an order that points at a retired row should show).
- **When an order takes stock.** PayPal orders take it when paid. "Contact to pay" and Pago Móvil orders take **none** while they are pending (the quote only checks the units exist): the admin takes the order by moving it out of `pending` in the back office, which decrements the stock atomically (`409 insufficient_stock` if the units are gone, even for a product retired since: `sellableOnly: false`), and cancelling it gives the units back. `orders.stock_reserved` records whether an order currently holds stock, so nothing is ever returned twice or invented. Orders made in the back office never touch stock.
- **Orders are never deleted.** There is no delete endpoint; an order is cancelled (`cancelled` status, which gives the reserved stock back). Statuses only move forward (`canMoveTo` in `orders/domain/order.ts`), and the items of an order can only be edited while it is `pending`.
- **Snapshots.** An order line copies name, sku, image, price, discount and tax when it is created, and the PayPal intent copies them too, so changing or retiring a product never changes a past order.

---

## Files on disk: pictures and order PDFs

Everything lives under `STORAGE_DIR` (no external storage). The `FileStorage` port (`modules/media/domain`) has one adapter, `LocalDiskFileStorage`: keys are validated against a strict pattern, the resolved path must stay inside the root, and writes are atomic (temp file + rename).

- **Pictures**: `POST /api/admin/media/images` (admin, multipart field `file`) decodes the file with `sharp`, accepts only jpeg/png/webp/gif (SVG is refused: it can carry scripts), applies the EXIF rotation, strips metadata, caps the longest side at 1600 px and stores WebP as `images/YYYY/MM/<uuid>.webp`. The database keeps the public URL `/api/media/images/YYYY/MM/<uuid>.webp`, served by `GET` with immutable caching. When a category/product/variant stops using a picture it is deleted from disk only if no live record and no order line references it (`MediaService.releaseUnused`).
- **Order PDFs**: generated with `pdfkit` right after an order is created (checkout, PayPal capture or back office) and regenerated when an admin edits it; stored as `invoices/YYYY/MM/<number>.pdf`. The document is built from the order's own snapshot (`buildOrderDocument`, pure and tested), drawn by the `OrderDocumentRenderer` port. `GET /api/checkout/orders/:id/pdf` (same visibility as the confirmation) and `GET /api/admin/orders/:id/pdf`. If the file is missing it is rebuilt on demand. Generation never makes an order fail.
- Standard fonts only: characters outside Latin-1 are drawn as `?`.

## Pago Móvil

Fourth way to pay (Venezuela), and the only one with no provider: the customer sends bolívares from their bank app and the store checks its own statement. `PagoMovilService` (`orders/application`) holds the store's account and the rate; `ExchangeRateGateway` (port) / `BcvExchangeRateGateway` (adapter) read the official BCV rate from `BCV_RATES_URL`.

- **Account**: bank code, phone and cédula/RIF, set by an admin at `GET/PUT /admin/settings/pago-movil` (stored in `site_settings`). The method is offered only when all three are set **and** a rate is available: `GET /checkout/config` then carries `pagoMovil: { bankCode, bankName, phone, document, rate, rateUpdatedAt }`, otherwise `pagoMovil: null` and the order endpoint answers `503 payment_not_configured`.
- **Rate**: cached 15 minutes in memory. Every successful fetch is also stored (`pagomovil.rate`, `pagomovil.rate_at`), so a restart with the source down still has the last known rate. With no rate at all the method is hidden rather than guessing one. A source answering outside 1..1,000,000 is treated as down.
- **Flow**: the customer pays first, then `POST /checkout/pago-movil/orders` with the cart, shipping, `reference` (4-20 digits), and the `bankCode` and `phone` they paid from. The server prices the cart, converts to bolívares at the current rate and saves a `pending` order (`payment_method = pago_movil`). Nothing about the amount comes from the client.
- **Order data**: the bank reference is the order's `transactionId`, stored as `<bank code>-<reference>` (unique: the same reference on two banks is fine, a reused one is the generic `409 duplicate_value` from the database constraint). The bolívar amount, the rate and the payer's bank and phone are in `payment.pagoMovil` (`payment_pago_movil` jsonb). Someone holding only a guest order's link does not see the payer's phone.
- **Confirming**: the owner gets the usual new-order email, flagged "payment pending" with the reference and amount to look up. Once the money is in the account an admin moves the order to `paid` in the back office; like "contact to pay", stock is only taken then (`reserveStock: false`). There is no automatic check against the bank.

## Order chat

A conversation between a signed-in customer and the store about one order, inside the `orders` module (`OrderChatService`, port `OrderMessageRepository`, table `order_messages`).

- **Who and when**: only orders placed while signed in have one (`orders.user_id` set). For a guest order the store's routes answer `422 chat_unavailable`, and reading it as a customer is a plain `404`. It is writable while the order is `pending`, `paid` or `shipped` and read-only once `delivered` or `cancelled` (`422 chat_closed`). The rule is `chatAvailability` in `orders/domain/order-message.ts`.
- **Customer routes** (a token is required; someone else's order is `404`): `GET /orders/:orderId/messages` (`{ open, messages }`, the whole thread, oldest first), `POST` on the same path (multipart: text field `body` up to 2000 characters, optional file `image`; 20 per minute), `POST .../read`, `GET .../:messageId/image`, and `GET /orders/mine/unread-messages` (replies not read yet, per order). **Admin routes**: the same four under `/admin/orders/:orderId/messages`, plus `GET /admin/messages/inbox` (conversations, most recently active first, with their unread count) and `GET /admin/messages/unread` (`{ threads }`). The back office orders list (`GET /admin/orders`) also tells, per order, `hasAccount` (it has a chat) and `unreadMessages` (customer messages waiting), added by `OrdersAdminService.listPage`. The front end polls these; there is no push.
- **Messages**: `sender` is `customer`, `admin` or `system`. A `system` message is written by `OrdersAdminService.update` when the status changes (`tryPostStatusChange`) and its `body` is the new status, which the front end translates; it never fails the update. `read_at` is when the *other* side read it, and it drives the unread counters and the "seen" tick. Messages are never edited or deleted.
- **Pictures are private.** They are normalized by `ImageProcessor` (a real image, EXIF stripped, max 1600 px, WebP), stored through `FileStorage` as `chat/<order id>/<uuid>.webp`, and only read back by the order's owner or an admin with `Cache-Control: private, no-store`. Never serve them from `media`, whose images are public. The key is never in a response, only `hasAttachment`. A picture whose message could not be saved is removed again.
- **Emails** (same rules as the new-order notice: no provider or no address means nothing is sent, and a failure is only logged). The customer is told when the store replies (`OrderChatNotificationsService`), at most one every 10 minutes per conversation (`shouldNotify`). The owner is **not** told message by message: `OrderUnreadDigestService` looks every 10 minutes whether four hours passed since the last digest (`messages.digest_sent_at` in `site_settings`, so a restart does not repeat it) and, if customer messages are still unread, sends one email to every notification address listing the conversations with a link each (`buildUnreadDigest`). Nothing unread means nothing sent. It is a plain timer inside the API: it assumes a single instance. System notes never send mail.

## Reviews

- A customer reviews a **product** (not a variant) with 1 to 5 stars, an optional title and a comment. One review per **purchase** and product (`product_reviews`, unique on `order_id + product_id`): buying the same product again allows a new review, written for the oldest delivered order not reviewed yet. **It is written once**: the customer can neither edit nor remove it (`review_already_written`); only an admin can correct its words (`PUT /admin/reviews/:id`, title and comment, never the stars) or hide it.
- Only a customer who **received** the product can review it: they own a `delivered` order with one of its variants (`OrderRepository.listDeliveredWith`). The customer marks a shipped order as received with `POST /orders/mine/:id/received` (`OrderReceiptService`: only the owner, only from `shipped`, repeating it is harmless); admins can still move it to delivered from the back office.
- Reviews are published at once. An admin hides one with `PUT /admin/reviews/:id/hidden` (`hidden_at`/`hidden_by`, logical delete: the row stays). The store can answer in public (`reply`).
- `products.rating_average` and `products.rating_count` hold the stars of the **visible** reviews, so lists show them without counting. `ReviewsService` refreshes them (through `ProductRepository.updateRating`) after every write, hide or show, in one transaction that first locks the product row (`ReviewRepository.lockProduct`), so two writes at once cannot leave them out of step and a double click cannot write a review twice. They are never edited by the product form.
- `GET /products/:id/reviews?rating=N` lists only the reviews with N stars (the summary still counts all of them). `GET /orders/:orderId/reviews` says which products of an order the signed-in customer already reviewed.
- `POST /orders/mine/:id/received` moves the order with a conditional `UPDATE ... WHERE status = 'shipped'` (`OrderRepository.markDelivered`), so an order an admin cancelled meanwhile is never brought back.
- Public views never include the author's account: `author_name` is a short name ("Ana L.") copied from the order's shipping details when the review is written.

## Wishlist

- A signed-in customer saves **products** (not variants) to come back to: `wishlist_items (user_id, product_id, created_at)`, primary key on both, cascading from users and products. Guests have no wishlist; the storefront sends them to the login.
- Only ids are stored. `GET /wishlist` reads the products from the catalog every time (`ProductRepository.findByIds`) and leaves out the ones that are not for sale (unpublished, retired, or without an active variant), so a product that comes back to the shop comes back to the list too. The controller shapes them with the catalog's `toPublicProduct`, the same view the shop uses.
- `PUT /wishlist/:productId` and `DELETE /wishlist/:productId` are idempotent (204). Saving a product that is not for sale is a `404`; the list holds up to `MAX_WISHLIST_ITEMS` (200), then `wishlist_full`.

## Binance Pay

Third way to pay, next to PayPal and "contact to pay". Port `BinancePayGateway` (`orders/domain`), adapter `BinancePayHttpGateway` (merchant API v2 over `fetch`, every request signed with HMAC-SHA512 over `timestamp
nonce
body
`).

1. `POST /api/checkout/binance/orders`: the server prices the cart, opens a Binance order for that total in `BINANCE_PAY_CURRENCY` (USDT, one to one with the dollar) and answers `{ reference, checkoutUrl }`. The reference is our `merchantTradeNo` (32 hex chars) and is stored as a `checkout_intents` row (`provider = binance`).
2. The customer pays on Binance and returns to the storefront, which calls `POST /api/checkout/binance/orders/:reference/confirm` until it stops answering `422 payment_not_completed`.
3. Confirming **asks Binance** for the order state (never trusts the redirect), checks it is `PAID` for exactly the expected amount and coin (`409 amount_mismatch` otherwise, refund by hand), claims the intent atomically and creates the paid order like PayPal does. Idempotent.
4. `POST /api/checkout/binance/webhook` (Binance notification) only re-runs step 3 for the reference it names; its content is not trusted. It always answers `SUCCESS`.

Tests use `FakeBinancePayGateway` (`test/support/test-app.ts`); the HTTP adapter has its own unit test for the signature and the parsing. There is no automatic refund.

## Cart and site content

- **Cart** (`modules/cart`): the signed-in customer's bag in `cart_items` (variant + quantity only). `GET/PUT /api/cart`, `POST /api/cart/merge` (guest bag into the account, quantities add up), `DELETE /api/cart`, and the public `POST /api/cart/price` that prices a guest's bag. Prices, names and availability are read from the catalog on every call; lines that cannot be bought drop out and quantities are trimmed to the stock. Reading never changes what is saved.
- **Site content** (`modules/content`): the texts the store may edit from the back office (header bar and home page). `CONTENT_KEYS` in `content/domain/content.ts` is the whitelist (keep it in sync with the storefront's `core/model/content.model.ts`); rows are `(key, lang) -> value` in `site_content`. `GET /api/content` is public, `PUT /api/admin/content` is admin-only and a blank value restores the default text. Values are plain text (the storefront escapes them).

---

## HTTP API conventions

- Global prefix `/api`. Public routes are marked `@Public()`; **everything else requires a Bearer token** (global `JwtAuthGuard`). Admin routes live under `/api/admin/*` and are `@Roles(UserRole.Admin)` at the controller level (global `RolesGuard`). A public route still receives `request.user` when a valid token is sent (used by checkout to link an order to an account).
- Validation: global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`. Unknown properties are rejected with 400. DTOs are classes with `class-validator` decorators and sensible defaults; ids in the path use `ParseUUIDPipe`.
- Pagination: `?page=1&pageSize=10` (max 100) -> `{ items, total, page, pageSize }` (`PageQueryDto`).
- Dates are ISO strings; ids are UUIDs; JSON is camelCase.
- Errors are JSON: `{ statusCode, code, message }`. Application code throws `DomainError` subclasses (`EntityNotFoundError` 404, `ConflictError` 409, `InsufficientStockError` 409, `BusinessRuleError` 422, `InvalidCredentialsError` 401, `PaymentGatewayError` 502, `PaymentNotConfiguredError` 503); **never throw `HttpException` outside `presentation/`**. The stable `code` is what clients translate; the `message` is English and for developers.
- Rate limits: 120 req/min per IP globally, 10/min on login/register, 30/min on checkout. Behind a reverse proxy configure Express `trust proxy` so the real client IP is used.
- Add `@ApiTags`/`@ApiBearerAuth` to new controllers; the Nest Swagger plugin infers schemas from DTOs.

### Endpoints (summary)

| Area | Routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login` (username **or** email), `GET /auth/me` |
| Reference | `GET /reference-data/{colors,sizes,genders}` |
| Storefront catalog | `GET /categories`, `/categories/featured`, `/categories/:id`; `GET /products` (shop search: `productName,categoryId,colorId,sizeId,genderCode,orderBy,page,pageSize`), `/products/featured`, `/products/new`, `/products/:id` (published only) |
| Checkout | `GET /checkout/config`, `POST /checkout/quote`, `POST /checkout/orders` (contact to pay), `POST /checkout/pago-movil/orders`, `POST /checkout/paypal/orders`, `POST /checkout/paypal/orders/:providerOrderId/capture`, `GET /checkout/orders/:id` |
| Account | `GET/PUT /profile`, `GET /orders/mine`, `GET /orders/mine/unread-messages`, `/orders/:orderId/messages` (order chat) |
| Back office | `/admin/{categories,products,customers,orders}` (list, get, create, `PUT` update, delete), `GET /admin/customers/all`, `GET /admin/variants/options`, `GET /admin/dashboard` |
| Ops | `GET /health` (liveness + DB) |

---

## Auth

- Register creates a **customer**; the API never lets a client choose a role. The only admin is created by the seed from env. Passwords: 8-72 chars, bcrypt cost 12 (`bcryptjs`, pure JS so it installs everywhere).
- Login does not reveal whether the username or the password was wrong and verifies a decoy hash for unknown users so timing does not leak which accounts exist.
- Access tokens are JWT (HS256) with `sub`, `username`, `role`. The role comes from the token; a revoked/demoted user keeps access until the token expires, so keep `JWT_EXPIRES_IN` short for production and add refresh tokens + a deny-list if you need instant revocation.
- `GET /auth/me` reloads the user from the database.
- `POST /auth/change-password` (signed in, `204`): `{ currentPassword, newPassword }`, with the same rules for the new password as register (8-72 chars and bytes). It needs the current password, so an open session is not enough to take the account over. A wrong one is a `422 current_password_incorrect`, **never** `InvalidCredentialsError` (401): the storefront treats a 401 as an expired session and signs the user out. The new one must differ (`password_unchanged`). It is throttled to 5 a minute, because it is where a stolen session would guess the current password. Tokens are stateless, so other sessions of the same account stay valid until they expire (the same limitation as a demoted role).
- **Recovering a forgotten password** (`PasswordResetService`, public routes, `204`, throttled to 5 a minute each): `POST /auth/forgot-password { login }` (username or email) emails a **six digit code** to the email of the account; `POST /auth/reset-password { login, code, newPassword }` sets the new password. Nothing reveals whether an account exists: asking always answers the same (nothing is sent for an unknown account, one without email, when the provider is off, or within a minute of the last code), and every reason a code is refused (no account, no open code, expired, used up, wrong) is the same `422 invalid_reset_code`. A code lives 15 minutes, allows 5 wrong tries, is used once, and a new one invalidates the previous. Only an HMAC of the code (keyed with `JWT_SECRET`) is stored in `password_resets`. `GET /auth/config` says `passwordReset: true` only when there is an email provider, so the storefront shows the option only when it can work. A wrong code is a business error (422), never a 401.

---

## Checkout and payments (the part that handles money)

The browser is never trusted for amounts. It sends **variant ids and quantities only**.

1. `QuoteService` loads the variants from the catalog, checks they exist, are active, belong to a published product and have stock, and prices them (`finalPrice` = price + tax, then discount). Shipping (see *Shipping by weight*) and total come from `buildQuote` in integer cents (`itemTotal + shippingCost === total` exactly, which PayPal validates).
2. **Contact to pay** (`POST /checkout/orders`): `OrderPlacementService` runs one transaction: find-or-create the customer by email, reserve stock, create the order (`pending`, payment `contact` + channel).
3. **PayPal**: `POST /checkout/paypal/orders` quotes the cart, creates the PayPal order through the `PaymentGateway` port (idempotent `PayPal-Request-Id`) and stores a `checkout_intents` row (items, shipping, quoted amount). `POST .../capture` then:
   - looks the intent up by PayPal order id (404 if unknown or owned by another user),
   - returns the existing order if it was already completed (**idempotent**),
   - atomically `claim`s the intent (`created -> capturing`) so concurrent captures cannot double-process,
   - captures at PayPal, requires status `completed`, and **verifies captured amount and currency equal the intent** (mismatch: intent `failed`, loud log, `409 amount_mismatch`, no order; money must be refunded manually),
   - creates the `paid` order, reserves stock and completes the intent in one transaction.
   - If stock ran out between quote and capture, the payment is real, so the order is saved as `pending` for manual handling (logged as an error) instead of being lost.
   - Transient failures release the intent (`capturing -> created`) so the buyer can retry safely.
4. `GET /checkout/orders/:id`: orders of signed-in customers are private to them (and admins); guest orders are readable by their unguessable UUID.
5. Admin order edits recompute totals server-side, keep the snapshot price of items already on the order, keep the original shipping cost, and **do not touch stock**.

The payment provider is a port (`orders/domain/payment-gateway.ts`); `PaypalPaymentGateway` is plain `fetch` against PayPal Orders v2 with a cached OAuth token and 15 s timeouts. Tests replace the port with `FakePaymentGateway`.

---

## Testing

- **Unit** (`src/**/*.spec.ts`): domain functions and application services with in-memory fakes of the ports (see `auth.service.spec.ts`, `quote.service.spec.ts`), the error filter, env validation. Fast, no I/O.
- **E2E** (`test/*.e2e-spec.ts`): the real Nest app + real PostgreSQL (`baddies_test`) through HTTP with supertest. They cover auth/roles, catalog search and admin CRUD, business rules, the whole checkout (quote, stock reservation/rollback, contact order, PayPal create/capture/idempotency/amount mismatch/out-of-stock after payment, privacy of orders) and profile. `createTestApp()` builds the app with `FakePaymentGateway`; tests create their own variants (`createVariant`) so they never depend on each other's data.
- When you add behavior, add the unit test for the rule and an e2e for the HTTP flow. A bug fix starts with a failing test.

---

## Adding a feature (checklist)

1. Schema change? Edit `schema.ts`, `npm run db:generate`, review SQL, `npm run db:migrate` (+ update the seed if demo data helps).
2. Domain: model + port in `domain/` (+ pure functions with a spec).
3. Application service enforcing the rules with `DomainError`s.
4. Adapter in `infrastructure/` and the binding in the module.
5. DTO + controller (`@Public()` / `@Roles()` decided explicitly; every new route is private by default).
6. Specs: unit for the rule, e2e for the route (including 401/403/400 cases).
7. `npm run typecheck && npm run lint && npm test && npm run test:e2e`.
8. If the response shape changed, update the front-end port/adapter (`../cloudshop/src/app/infrastructure/http`) and its spec.

## Comments and duplicated code

### Do not add comments to files that have none

Comments are the exception, not the default. A file or area that carries no comments stays without them: do not add JSDoc, `//` notes or section banners that narrate what the code does. Name things so the code reads on its own. A short comment is only justified for something the code cannot say (a hidden constraint, a non-obvious invariant, the WHY), and then it matches the surrounding file's style. Adding comments to a file that had none is bad practice.

### Reuse what exists, never duplicate it

Before writing a helper, validator, mapper, query, DTO or service method, search the codebase (by name, by concept and by a piece of the logic) for one that already does it, and use or extend it. Copying or re-implementing existing code is bad practice: if the existing piece almost fits, generalise it in the lowest layer that needs it (`common/` when several modules use it) instead of forking it. Two copies of the same logic are two places to fix, and they drift apart.

## Forbidden patterns

| Forbidden | Use instead |
|---|---|
| Comments added to a file that has none | let the code read on its own; only the WHY, only when needed |
| Copying or re-writing logic that already exists | find it, reuse it or extend it in the lowest shared layer |
| Business rules in controllers or repositories | application services |
| Drizzle / SQL / `Database` outside `infrastructure/` and `database/` | a port + adapter |
| Importing another module's `infrastructure/` | the port that module exports |
| `HttpException` thrown from application/domain | `DomainError` subclasses |
| Trusting client-sent prices, totals, roles or user ids | recompute on the server; take the user from the token |
| Float math on money | integer cents helpers |
| Read-then-write on stock or any counter | one atomic `UPDATE ... WHERE` |
| `DELETE FROM` on categories, products, variants, customers or orders | soft delete (`deleted_at`) / cancel the order |
| A query over soft-deletable tables without `deleted_at IS NULL` | filter it |
| Writing uploaded files anywhere but through `FileStorage` | the port |
| Letting an admin type any translation key into the content manager | the `CONTENT_KEYS` whitelist |
| `Promise.all` on `database.client` | sequential awaits |
| A new route without an explicit `@Public()` or `@Roles()` decision | private by default; decide on purpose |
| Missing `.js` in a relative import | add it |
| `synchronize`/`drizzle-kit push` against shared databases | generated, reviewed migrations |
| Secrets or `.env*` in git | `.env.example` only |
| Logging passwords, tokens, PayPal secrets or full card/PII payloads | log ids and codes |

## PR checklist

- [ ] New routes: auth/roles decided, DTO validated, Swagger tags
- [ ] Layer rules respected (no ORM in application, no cross-module infrastructure imports)
- [ ] Migration generated and reviewed (if the schema changed)
- [ ] Unit + e2e tests added; `npm run typecheck`, `lint`, `test`, `test:e2e` pass
- [ ] Money handled in cents; stock changes atomic and transactional
- [ ] No new `any`; no secrets; error `code`s documented if clients must translate them
- [ ] No comments added to files that had none; nothing duplicated that already existed (searched before writing)
- [ ] Front-end adapter/spec updated if a response shape changed

## Shipping address and states

`CustomerDetails` (profiles, checkout, order snapshots) carries a required `state`. When `country` is `VE`, `IsStateOfCountry` only accepts one of the 24 federal entities in `common/domain/venezuela.ts` (exact spelling); for any other country the state is free text. Orders and payment intents are JSONB, so records written before the field existed have no `state`: the order and intent repositories read them as `''`, and the PDF/email line is built without a stray comma (`cityLine` in `order-document.ts`). `profiles.state` is a column (migration `0010_profile_state`), and new profiles default to country `VE`. The storefront keeps the same list in `core/model/venezuela.model.ts`.

## Footer social links

`GET /api/content/social` (public) returns `{ instagram, tiktok, facebook, pinterest }` with the address of each network or `null`; `PUT /api/admin/content/social` (admin) replaces all four (a blank or `null` one clears that network; only `http(s)://` addresses are accepted). They are stored in `site_settings` under `social.<network>` and handled by `SettingsService.socialLinks()` / `updateSocialLinks()`. The list of networks (`SOCIAL_NETWORKS` in `modules/settings/domain/settings.ts`) must match the storefront's.

## Under construction mode

`GET /api/content/maintenance` (public) answers `{ enabled }`; `PUT /api/admin/content/maintenance` (admin, body `{ enabled: boolean }`) turns it on or off. It is stored in `site_settings` under `site.maintenance` (`"true"`, and no row when off) by `SettingsService.maintenance()` / `updateMaintenance()`. While it is on, **starting a purchase is refused** with `503 store_closed` (`StoreClosedError`, checked by `CheckoutService.requireOpen`): `POST /checkout/orders` (contact to pay), `POST /checkout/pago-movil/orders`, `POST /checkout/paypal/orders` and `POST /checkout/binance/orders`. An admin is let through (to try the checkout before opening). What is **not** blocked, on purpose: payments already underway (PayPal capture, Binance confirm and webhook: the customer already approved or paid, and refusing would leave money moved with no order), pricing (`/checkout/quote`), the checkout settings, reading an order or its PDF, the catalog, and orders created by hand in the back office.

## Deployment

Production runs on a Hetzner server (Docker Compose behind Caddy). **How to deploy, verify and operate it is in `C:\dev\cloudshop-deploy\deploy.md`: read it before deploying.** The API image is built from this folder's `Dockerfile`; the `migrate` job there applies `drizzle/` migrations and the seed (`SEED_DEMO_DATA=false` in production). Never commit or push, and never print the server's secrets.

## Shipping by weight

`calculateShipping` (`orders/domain/checkout.ts`) adds up `products.weight` (kg, per unit, in grams to avoid float drift) of the units whose product does not have `free_shipping`, and charges the first rate with `upToKg` at or above it, or `overCost` above the heaviest one. Nothing is charged when every product ships free, or when `freeFromEnabled` is on and the item total reaches `freeFrom`.

The policy is edited at `GET/PUT /api/admin/settings/shipping` (`{ rates: [{ upToKg, cost }], overCost, freeFromEnabled, freeFrom }`), stored as JSON in `site_settings` under `shipping.policy` and read by `SettingsService.shippingPolicy()`. While nothing is saved it has no rates, `overCost = FLAT_SHIPPING_COST` and free from `FREE_SHIPPING_THRESHOLD`. `GET /checkout/config` publishes only `freeShippingThreshold` (`null` when switched off). Orders and payment intents keep the cost they were quoted with.

## Promo codes, promoters and affiliate commissions

- **Data model** (migrations `0022_promo_codes_promoters.sql` and `0023_page_views_referral_code.sql`): `promoters`, `promo_codes`, `promo_redemptions`, `promoter_payouts`, plus `promo_code_id` / `promo_code` / `promo_discount` on `orders`, `promo` JSONB snapshot on `checkout_intents`, and `referral_code` on `page_views`.
- **Order pricing**: `orders.discount` stays item-level; `orders.promo_discount` is order-level (`total = subtotal - discount + tax - promoDiscount + shippingCost`). Free shipping is evaluated on net merchandise (`itemTotal - promoDiscount`), and PayPal receives `breakdown.discount` when `promoDiscount > 0`. Zero-total orders (`total <= 0`) are refused on PayPal, Binance Pay, and Pago Móvil (`422 zero_total_not_payable`).
- **Atomic limits & anti-fraud**: `PromotionsService.evaluateForCheckout` blocks self-referral (matching promoter `userId` or email), dates, `minOrderAmount`, global `maxUses`, and `maxUsesPerCustomer` (matching `userId` or `lower(customerEmail)` across non-cancelled redemptions). Direct orders (`contact`, `pago_movil`) use an atomic `UPDATE ... WHERE uses_count < max_uses` inside `OrderPlacementService`'s transaction; already-captured external payments (PayPal/Binance) use the intent's promo snapshot and an unconditional increment so a paid order is never rolled back.
- **Commission lifecycle & payouts**: redemptions for promoter codes start `pending` (store coupons start `none`), move to `approved` automatically when the order reaches `delivered` (via `OrdersAdminService.update` or `OrderReceiptService.markReceived`), and move to `cancelled` (restoring `uses_count`) if the order is cancelled. Editing a `pending` order's items recalculates `promoDiscount` and `commissionAmount` from the redemption's snapshotted rule. `POST /api/admin/promoter-payouts` locks eligible `approved` rows `FOR UPDATE`, sums in cents, creates the payout, and marks them `paid` in one transaction.
- **Promoter emails & referral analytics**: `PromoterNotificationsService` sends Brevo emails (fire-and-forget after commit, never throws) on new pending commission and on payout registration. `POST /api/analytics/hit` accepts optional `referralCode`, and `GET /api/admin/analytics` returns `referralClicks` (`code`, `clicks`, `uniqueVisitors`, `conversions`).
