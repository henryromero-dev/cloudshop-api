import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Single schema file on purpose: drizzle-kit loads it without module resolution, and the whole data model reads top to bottom.
 * Tables are grouped by bounded context: identity, catalog, sales.
 */

const money = (name: string) =>
  numeric(name, { precision: 12, scale: 2, mode: 'number' });
const percent = (name: string) =>
  numeric(name, { precision: 5, scale: 2, mode: 'number' });
const moment = (name: string) =>
  timestamp(name, { withTimezone: true, mode: 'date' });

const timestamps = {
  createdAt: moment('created_at').notNull().defaultNow(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
};

/**
 * Catalog and customer rows are never physically deleted: orders keep pointing at them.
 * A row with deleted_at set is invisible to every query; unique values (code, sku, email) are freed for reuse.
 */
const softDelete = {
  deletedAt: moment('deleted_at'),
};

const audit = {
  ...timestamps,
  createdBy: varchar('created_by', { length: 64 }).notNull().default('system'),
  updatedBy: varchar('updated_by', { length: 64 }).notNull().default('system'),
};

export const userRole = pgEnum('user_role', ['admin', 'customer']);
export const orderStatus = pgEnum('order_status', [
  'pending',
  'paid',
  'shipped',
  'delivered',
  'cancelled',
]);
export const messageSender = pgEnum('message_sender', ['customer', 'admin', 'system']);
export const paymentMethod = pgEnum('payment_method', ['paypal', 'binance', 'pago_movil', 'contact']);
export const contactChannel = pgEnum('contact_channel', [
  'email',
  'phone',
  'whatsapp',
]);
export const intentStatus = pgEnum('checkout_intent_status', [
  'created',
  'capturing',
  'completed',
  'failed',
]);
export const promoDiscountType = pgEnum('promo_discount_type', [
  'percentage',
  'fixed',
]);
export const redemptionStatus = pgEnum('redemption_status', [
  'none',
  'pending',
  'approved',
  'paid',
  'cancelled',
]);
export const payoutMethod = pgEnum('payout_method', [
  'pago_movil',
  'binance',
  'paypal',
  'other',
]);

export const orderNumberSeq = pgSequence('order_number_seq', {
  startWith: 1001,
});

/* ------------------------------- identity ------------------------------- */

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: varchar('username', { length: 32 }).notNull(),
    email: varchar('email', { length: 254 }),
    displayName: varchar('display_name', { length: 80 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRole('role').notNull().default('customer'),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('users_username_lower_uq').on(sql`lower(${table.username})`),
    uniqueIndex('users_email_lower_uq').on(sql`lower(${table.email})`),
  ],
);

/** The codes sent by email to choose a new password. Only a keyed hash of the code is kept. */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    expiresAt: moment('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: moment('used_at'),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [index('password_resets_user_idx').on(table.userId, table.createdAt)],
);

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 254 }).notNull().default(''),
  firstName: varchar('first_name', { length: 80 }).notNull().default(''),
  lastName: varchar('last_name', { length: 80 }).notNull().default(''),
  phone: varchar('phone', { length: 40 }).notNull().default(''),
  documentId: varchar('document_id', { length: 20 }).notNull().default(''),
  address: varchar('address', { length: 200 }).notNull().default(''),
  city: varchar('city', { length: 80 }).notNull().default(''),
  state: varchar('state', { length: 80 }).notNull().default(''),
  zip: varchar('zip', { length: 20 }).notNull().default(''),
  country: char('country', { length: 2 }).notNull().default('VE'),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

/* ------------------------------- content -------------------------------- */

/**
 * Texts of the storefront that the store can change from the back office, one row per text and language.
 * A missing row means "use the default text that ships with the app".
 */
export const siteContent = pgTable(
  'site_content',
  {
    key: varchar('key', { length: 80 }).notNull(),
    lang: char('lang', { length: 2 }).notNull(),
    value: text('value').notNull(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
    updatedBy: varchar('updated_by', { length: 64 })
      .notNull()
      .default('system'),
  },
  (table) => [primaryKey({ columns: [table.key, table.lang] })],
);

/**
 * Store-wide parameters the owner changes from the back office, one row per setting (key and text value).
 * The meaning and validation of each key live in `modules/settings/domain/settings.ts`; a missing row means "not set".
 */
export const siteSettings = pgTable('site_settings', {
  key: varchar('key', { length: 80 }).primaryKey(),
  value: text('value').notNull(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
  updatedBy: varchar('updated_by', { length: 64 }).notNull().default('system'),
});

/* ------------------------------- catalog -------------------------------- */

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    code: varchar('code', { length: 32 }).notNull(),
    description: text('description').notNull().default(''),
    image: text('image'),
    featured: boolean('featured').notNull().default(false),
    metaTitle: varchar('meta_title', { length: 200 }).notNull().default(''),
    metaKeywords: varchar('meta_keywords', { length: 400 })
      .notNull()
      .default(''),
    metaDescription: text('meta_description').notNull().default(''),
    ...audit,
    ...softDelete,
  },
  (table) => [
    uniqueIndex('categories_code_uq')
      .on(table.code)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export const colors = pgTable('colors', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 60 }).notNull(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  hex: varchar('hex', { length: 9 }).notNull(),
});

export const sizes = pgTable('sizes', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 60 }).notNull(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const genders = pgTable('genders', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 60 }).notNull(),
  code: varchar('code', { length: 8 }).notNull().unique(),
});

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description').notNull().default(''),
    brand: varchar('brand', { length: 120 }).notNull().default(''),
    weight: numeric('weight', { precision: 8, scale: 3, mode: 'number' })
      .notNull()
      .default(0),
    freeShipping: boolean('free_shipping').notNull().default(false),
    keywords: varchar('keywords', { length: 400 }).notNull().default(''),
    published: boolean('published').notNull().default(false),
    featured: boolean('featured').notNull().default(false),
    isNew: boolean('is_new').notNull().default(false),
    mainImage: text('main_image').notNull().default(''),
    ratingAverage: numeric('rating_average', { precision: 3, scale: 2, mode: 'number' })
      .notNull()
      .default(0),
    ratingCount: integer('rating_count').notNull().default(0),
    ...audit,
    ...softDelete,
  },
  (table) => [
    index('products_published_idx').on(table.published),
    index('products_created_at_idx').on(table.createdAt),
  ],
);

export const productCategories = pgTable(
  'product_categories',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.categoryId] }),
    index('product_categories_category_idx').on(table.categoryId),
  ],
);

export const variants = pgTable(
  'variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 200 }).notNull(),
    sku: varchar('sku', { length: 64 }).notNull(),
    stock: integer('stock').notNull().default(0),
    price: money('price').notNull().default(0),
    discount: percent('discount').notNull().default(0),
    tax: percent('tax').notNull().default(0),
    image: text('image').notNull().default(''),
    isMain: boolean('is_main').notNull().default(false),
    active: boolean('active').notNull().default(true),
    zIndex: integer('z_index').notNull().default(0),
    colorId: uuid('color_id').references(() => colors.id, {
      onDelete: 'set null',
    }),
    sizeId: uuid('size_id').references(() => sizes.id, {
      onDelete: 'set null',
    }),
    genderId: uuid('gender_id').references(() => genders.id, {
      onDelete: 'set null',
    }),
    ...softDelete,
  },
  (table) => [
    index('variants_product_idx').on(table.productId),
    uniqueIndex('variants_sku_uq')
      .on(table.sku)
      .where(sql`${table.deletedAt} is null`),
    check('variants_stock_non_negative', sql`${table.stock} >= 0`),
    check('variants_price_non_negative', sql`${table.price} >= 0`),
    check('variants_discount_range', sql`${table.discount} between 0 and 100`),
    check('variants_tax_range', sql`${table.tax} between 0 and 100`),
  ],
);

/* -------------------------------- sales --------------------------------- */

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    firstName: varchar('first_name', { length: 80 }).notNull(),
    lastName: varchar('last_name', { length: 80 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(),
    phone: varchar('phone', { length: 40 }).notNull().default(''),
    documentId: varchar('document_id', { length: 20 }).notNull().default(''),
    address: varchar('address', { length: 300 }).notNull().default(''),
    loyaltyPoints: integer('loyalty_points').notNull().default(0),
    ...audit,
    ...softDelete,
  },
  (table) => [
    uniqueIndex('customers_email_lower_uq')
      .on(sql`lower(${table.email})`)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export interface ShippingDetailsJson {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  /** Missing on orders and payment intents created before the field existed. */
  documentId?: string;
  address: string;
  city: string;
  /** Missing on orders and payment intents created before the field existed. */
  state?: string;
  zip: string;
  country: string;
}

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: varchar('number', { length: 20 }).notNull().unique(),
    customerId: uuid('customer_id').references(() => customers.id, {
      onDelete: 'set null',
    }),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    status: orderStatus('status').notNull().default('pending'),
    subtotal: money('subtotal').notNull().default(0),
    discount: money('discount').notNull().default(0),
    promoCodeId: uuid('promo_code_id').references(() => promoCodes.id, {
      onDelete: 'set null',
    }),
    promoCode: varchar('promo_code', { length: 32 }),
    promoDiscount: money('promo_discount').notNull().default(0),
    tax: money('tax').notNull().default(0),
    shippingCost: money('shipping_cost').notNull().default(0),
    total: money('total').notNull().default(0),
    shipping: jsonb('shipping').$type<ShippingDetailsJson>(),
    paymentMethod: paymentMethod('payment_method'),
    paymentTransactionId: varchar('payment_transaction_id', {
      length: 64,
    }).unique(),
    payerEmail: varchar('payer_email', { length: 254 }),
    contactChannel: contactChannel('contact_channel'),
    paymentPagoMovil: jsonb('payment_pago_movil').$type<{
      amountVes: number;
      rate: number;
      bankCode: string;
      phone: string;
    }>(),
    invoiceKey: varchar('invoice_key', { length: 160 }),
    /** True while the order is holding units of stock. "Contact to pay" orders only hold it once the admin takes them. */
    stockReserved: boolean('stock_reserved').notNull().default(false),
    ...audit,
  },
  (table) => [
    index('orders_customer_idx').on(table.customerId),
    index('orders_user_idx').on(table.userId),
    index('orders_created_at_idx').on(table.createdAt),
    check('orders_promo_discount_non_negative', sql`${table.promoDiscount} >= 0`),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => variants.id, {
      onDelete: 'set null',
    }),
    name: varchar('name', { length: 200 }).notNull(),
    sku: varchar('sku', { length: 64 }).notNull().default(''),
    image: text('image').notNull().default(''),
    quantity: integer('quantity').notNull(),
    price: money('price').notNull(),
    discount: percent('discount').notNull().default(0),
    tax: percent('tax').notNull().default(0),
    total: money('total').notNull(),
  },
  (table) => [
    index('order_items_order_idx').on(table.orderId),
    index('order_items_variant_idx').on(table.variantId),
    index('order_items_image_idx').on(table.image),
    check('order_items_quantity_positive', sql`${table.quantity} > 0`),
  ],
);

/** The saved shopping cart of a signed-in user: variant and quantity only, prices come from the catalog. */
export const cartItems = pgTable(
  'cart_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.variantId] }),
    check('cart_items_quantity_range', sql`${table.quantity} between 1 and 50`),
  ],
);

/** The products a customer saved to come back to. */
export const wishlistItems = pgTable(
  'wishlist_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.productId] }),
    index('wishlist_items_user_idx').on(table.userId, table.createdAt),
  ],
);

export interface IntentItemJson {
  variantId: string;
  quantity: number;
  unitPrice: number;
  /** Snapshot taken when the payment was opened, so the order keeps its details even if the variant is retired meanwhile. */
  productId?: string;
  name?: string;
  sku?: string;
  image?: string;
}

export interface IntentPromoJson {
  promoCodeId: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  maxDiscount: number | null;
  discountAmount: number;
  promoterId: string | null;
  commissionRate: number;
}

export interface ReviewVariantJson {
  color: string | null;
  colorHex: string | null;
  size: string | null;
}

export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The purchase the review is about: buying the product again allows another review. */
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    authorName: varchar('author_name', { length: 80 }).notNull(),
    /** The color and size of what was bought, copied when the review is written. */
    variants: jsonb('variants').$type<ReviewVariantJson[]>().notNull().default([]),
    rating: smallint('rating').notNull(),
    title: varchar('title', { length: 120 }).notNull().default(''),
    comment: text('comment').notNull().default(''),
    reply: text('reply'),
    repliedAt: moment('replied_at'),
    hiddenAt: moment('hidden_at'),
    hiddenBy: varchar('hidden_by', { length: 64 }),
    ...audit,
  },
  (table) => [
    uniqueIndex('product_reviews_order_product_uq').on(table.orderId, table.productId),
    index('product_reviews_user_product_idx').on(table.userId, table.productId),
    index('product_reviews_product_idx').on(table.productId, table.createdAt),
    check('product_reviews_rating_range', sql`${table.rating} between 1 and 5`),
  ],
);

export const orderMessages = pgTable(
  'order_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    sender: messageSender('sender').notNull(),
    body: text('body').notNull().default(''),
    attachmentKey: varchar('attachment_key', { length: 160 }),
    createdAt: moment('created_at').notNull().defaultNow(),
    readAt: moment('read_at'),
  },
  (table) => [
    index('order_messages_order_idx').on(table.orderId, table.createdAt),
    index('order_messages_unread_idx')
      .on(table.sender)
      .where(sql`${table.readAt} is null`),
  ],
);

export const checkoutIntents = pgTable(
  'checkout_intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: varchar('provider', { length: 20 }).notNull().default('paypal'),
    providerOrderId: varchar('provider_order_id', { length: 64 })
      .notNull()
      .unique(),
    status: intentStatus('status').notNull().default('created'),
    items: jsonb('items').$type<IntentItemJson[]>().notNull(),
    promo: jsonb('promo').$type<IntentPromoJson>(),
    shipping: jsonb('shipping').$type<ShippingDetailsJson>().notNull(),
    shippingCost: money('shipping_cost').notNull(),
    amount: money('amount').notNull(),
    currency: varchar('currency', { length: 10 }).notNull(),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    orderId: uuid('order_id').references(() => orders.id, {
      onDelete: 'set null',
    }),
    createdAt: moment('created_at').notNull().defaultNow(),
    claimedAt: moment('claimed_at'),
    completedAt: moment('completed_at'),
  },
  (table) => [
    index('checkout_intents_status_idx').on(table.status),
    index('checkout_intents_user_idx').on(table.userId),
  ],
);

/* ------------------------------ promotions ------------------------------ */

export const promoters = pgTable(
  'promoters',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    defaultCommissionRate: percent('default_commission_rate')
      .notNull()
      .default(10),
    payoutMethod: payoutMethod('payout_method'),
    payoutDetails: text('payout_details').notNull().default(''),
    notes: text('notes').notNull().default(''),
    active: boolean('active').notNull().default(true),
    ...audit,
    ...softDelete,
  },
  (table) => [
    uniqueIndex('promoters_email_lower_uq')
      .on(sql`lower(${table.email})`)
      .where(sql`${table.deletedAt} is null`),
    uniqueIndex('promoters_user_uq')
      .on(table.userId)
      .where(sql`${table.deletedAt} is null and ${table.userId} is not null`),
    check(
      'promoters_commission_range',
      sql`${table.defaultCommissionRate} between 0 and 100`,
    ),
  ],
);

export const promoCodes = pgTable(
  'promo_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: varchar('code', { length: 32 }).notNull(),
    description: varchar('description', { length: 200 }).notNull().default(''),
    promoterId: uuid('promoter_id').references(() => promoters.id, {
      onDelete: 'set null',
    }),
    discountType: promoDiscountType('discount_type').notNull(),
    discountValue: money('discount_value').notNull(),
    maxDiscount: money('max_discount'),
    minOrderAmount: money('min_order_amount'),
    commissionRate: percent('commission_rate'),
    maxUses: integer('max_uses'),
    maxUsesPerCustomer: integer('max_uses_per_customer'),
    usesCount: integer('uses_count').notNull().default(0),
    startsAt: moment('starts_at'),
    expiresAt: moment('expires_at'),
    active: boolean('active').notNull().default(true),
    ...audit,
    ...softDelete,
  },
  (table) => [
    uniqueIndex('promo_codes_code_upper_uq')
      .on(sql`upper(${table.code})`)
      .where(sql`${table.deletedAt} is null`),
    index('promo_codes_promoter_idx').on(table.promoterId),
    check('promo_codes_discount_value_positive', sql`${table.discountValue} > 0`),
    check(
      'promo_codes_percentage_cap',
      sql`${table.discountType} <> 'percentage' or ${table.discountValue} <= 100`,
    ),
    check(
      'promo_codes_max_discount_positive',
      sql`${table.maxDiscount} is null or ${table.maxDiscount} > 0`,
    ),
    check(
      'promo_codes_min_order_non_negative',
      sql`${table.minOrderAmount} is null or ${table.minOrderAmount} >= 0`,
    ),
    check(
      'promo_codes_commission_range',
      sql`${table.commissionRate} is null or ${table.commissionRate} between 0 and 100`,
    ),
    check(
      'promo_codes_max_uses_positive',
      sql`${table.maxUses} is null or ${table.maxUses} > 0`,
    ),
    check(
      'promo_codes_max_uses_per_customer_positive',
      sql`${table.maxUsesPerCustomer} is null or ${table.maxUsesPerCustomer} > 0`,
    ),
    check('promo_codes_uses_count_non_negative', sql`${table.usesCount} >= 0`),
  ],
);

export const promoterPayouts = pgTable(
  'promoter_payouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promoterId: uuid('promoter_id')
      .notNull()
      .references(() => promoters.id, { onDelete: 'restrict' }),
    amount: money('amount').notNull(),
    method: payoutMethod('method').notNull(),
    reference: varchar('reference', { length: 120 }).notNull().default(''),
    notes: text('notes').notNull().default(''),
    paidAt: moment('paid_at').notNull().defaultNow(),
    ...audit,
  },
  (table) => [
    index('promoter_payouts_promoter_idx').on(table.promoterId, table.paidAt),
    check('promoter_payouts_amount_positive', sql`${table.amount} > 0`),
  ],
);

export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    promoCodeId: uuid('promo_code_id')
      .notNull()
      .references(() => promoCodes.id, { onDelete: 'restrict' }),
    promoterId: uuid('promoter_id').references(() => promoters.id, {
      onDelete: 'set null',
    }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    customerEmail: varchar('customer_email', { length: 254 }).notNull(),
    codeSnapshot: varchar('code_snapshot', { length: 32 }).notNull(),
    discountType: promoDiscountType('discount_type').notNull(),
    discountValue: money('discount_value').notNull(),
    maxDiscount: money('max_discount'),
    discountAmount: money('discount_amount').notNull(),
    commissionableAmount: money('commissionable_amount').notNull(),
    commissionRate: percent('commission_rate').notNull().default(0),
    commissionAmount: money('commission_amount').notNull().default(0),
    status: redemptionStatus('status').notNull().default('pending'),
    statusReason: varchar('status_reason', { length: 240 }).notNull().default(''),
    approvedAt: moment('approved_at'),
    paidAt: moment('paid_at'),
    cancelledAt: moment('cancelled_at'),
    payoutId: uuid('payout_id').references(() => promoterPayouts.id, {
      onDelete: 'set null',
    }),
    ...audit,
  },
  (table) => [
    uniqueIndex('promo_redemptions_order_uq').on(table.orderId),
    index('promo_redemptions_code_idx').on(table.promoCodeId, table.createdAt),
    index('promo_redemptions_promoter_idx').on(
      table.promoterId,
      table.status,
      table.createdAt,
    ),
    index('promo_redemptions_customer_email_idx').on(
      table.promoCodeId,
      sql`lower(${table.customerEmail})`,
    ),
    index('promo_redemptions_user_idx').on(table.promoCodeId, table.userId),
    index('promo_redemptions_payout_idx').on(table.payoutId),
    check(
      'promo_redemptions_amounts_non_negative',
      sql`${table.discountAmount} >= 0 and ${table.commissionableAmount} >= 0 and ${table.commissionAmount} >= 0`,
    ),
    check(
      'promo_redemptions_commission_range',
      sql`${table.commissionRate} between 0 and 100`,
    ),
    check(
      'promo_redemptions_paid_requires_payout',
      sql`${table.status} <> 'paid' or ${table.payoutId} is not null`,
    ),
  ],
);

/* ------------------------------ analytics ------------------------------- */

/**
 * One row per page opened by a visitor who accepted analytics. It holds no address, cookie or account: `visitor_hash`
 * is keyed with the server secret and the day, so it tells two visitors apart within a day and nothing more.
 */
export const pageViews = pgTable(
  'page_views',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    createdAt: moment('created_at').notNull().defaultNow(),
    visitorHash: varchar('visitor_hash', { length: 32 }).notNull(),
    path: varchar('path', { length: 300 }).notNull(),
    referrerHost: varchar('referrer_host', { length: 120 }),
    referralCode: varchar('referral_code', { length: 32 }),
    device: varchar('device', { length: 10 }).notNull(),
  },
  (table) => [
    index('page_views_created_idx').on(table.createdAt),
    index('page_views_referral_idx')
      .on(table.referralCode, table.createdAt)
      .where(sql`${table.referralCode} is not null`),
  ],
);

/* ------------------------------- magazine ------------------------------- */

/**
 * Shape of a magazine page canvas is owned by the magazine module (`page-document.ts`), which validates it with zod;
 * the schema file stays free of imports, so here it is just a JSON object.
 */
export type PageDocumentJson = Record<string, unknown>;

/**
 * The pages of the storefront magazine, one continuous list ordered by `position`. `doc` is the whole canvas of the
 * page (background + stacked elements); the API validates and sanitizes it before it reaches this column.
 * Only `published` pages are shown to visitors. Pages are really deleted: nothing else points at them.
 */
export const magazinePages = pgTable(
  'magazine_pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    position: integer('position').notNull(),
    title: varchar('title', { length: 120 }).notNull(),
    published: boolean('published').notNull().default(false),
    doc: jsonb('doc').$type<PageDocumentJson>().notNull(),
    ...audit,
  },
  (table) => [index('magazine_pages_position_idx').on(table.position)],
);

/* ------------------------------ relations ------------------------------- */

export const categoryRelations = relations(categories, ({ many }) => ({
  productLinks: many(productCategories),
}));

export const productRelations = relations(products, ({ many }) => ({
  variants: many(variants),
  categoryLinks: many(productCategories),
}));

export const productCategoryRelations = relations(
  productCategories,
  ({ one }) => ({
    product: one(products, {
      fields: [productCategories.productId],
      references: [products.id],
    }),
    category: one(categories, {
      fields: [productCategories.categoryId],
      references: [categories.id],
    }),
  }),
);

export const variantRelations = relations(variants, ({ one }) => ({
  product: one(products, {
    fields: [variants.productId],
    references: [products.id],
  }),
  color: one(colors, { fields: [variants.colorId], references: [colors.id] }),
  size: one(sizes, { fields: [variants.sizeId], references: [sizes.id] }),
  gender: one(genders, {
    fields: [variants.genderId],
    references: [genders.id],
  }),
}));

export const orderRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  items: many(orderItems),
}));

export const orderItemRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  variant: one(variants, { fields: [orderItems.variantId], references: [variants.id] }),
}));
