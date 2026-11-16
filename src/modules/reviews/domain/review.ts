import { Page, PageRequest } from '../../../common/domain/page.js';

export const MAX_TITLE = 120;
export const MAX_COMMENT = 2000;
export const MAX_REPLY = 1000;
export const MAX_AUTHOR_NAME = 80;

/** The color and size of what was bought, as they were when the review was written. */
export interface ReviewVariant {
  color: string | null;
  colorHex: string | null;
  size: string | null;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  orderId: string;
  variants: ReviewVariant[];
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  reply: string | null;
  repliedAt: Date | null;
  hiddenAt: Date | null;
  hiddenBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewDraft {
  rating: number;
  title: string;
  comment: string;
}

export interface NewReview extends ReviewDraft {
  productId: string;
  userId: string;
  orderId: string;
  variants: ReviewVariant[];
  authorName: string;
}

export interface AdminReview extends Review {
  productName: string;
}

export const ReviewVisibility = {
  Visible: 'visible',
  Hidden: 'hidden',
  All: 'all',
} as const;
export type ReviewVisibility = (typeof ReviewVisibility)[keyof typeof ReviewVisibility];

export interface AdminReviewFilter {
  visibility: ReviewVisibility;
  productId?: string;
}

export interface RatingSummary {
  average: number;
  count: number;
  distribution: number[];
}

export function summarize(distribution: number[]): RatingSummary {
  const count = distribution.reduce((sum, votes) => sum + votes, 0);
  const stars = distribution.reduce((sum, votes, index) => sum + votes * (index + 1), 0);
  return { average: count ? Math.round((stars / count) * 100) / 100 : 0, count, distribution };
}

/** The variants of the product that an order has, with their color and size, without repeats. Variants with neither are left out. */
export function variantsBought(
  lines: { variantId: string | null; productId: string | null }[],
  productId: string,
  catalog: { id: string; color: { name: string; hex: string } | null; size: { code: string } | null }[],
): ReviewVariant[] {
  const seen = new Set<string>();
  const result: ReviewVariant[] = [];
  for (const line of lines) {
    const variant = line.productId === productId ? catalog.find((candidate) => candidate.id === line.variantId) : undefined;
    if (!variant || (!variant.color && !variant.size)) {
      continue;
    }
    const entry = { color: variant.color?.name ?? null, colorHex: variant.color?.hex ?? null, size: variant.size?.code ?? null };
    const key = `${entry.color}|${entry.size}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(entry);
    }
  }
  return result;
}

export function shortName(firstName: string, lastName: string): string {
  const first = firstName.trim().slice(0, MAX_AUTHOR_NAME - 3);
  const initial = [...lastName.trim()][0];
  return initial ? `${first} ${initial.toUpperCase()}.`.trim() : first;
}

export abstract class ReviewRepository {
  public abstract findById(id: string): Promise<Review | null>;
  public abstract listByUserAndProduct(userId: string, productId: string): Promise<Review[]>;
  public abstract create(review: NewReview, actor: string): Promise<Review>;
  /** Replaces the words of a review (an admin correcting it). The stars and the author stay as the customer left them. */
  public abstract setText(id: string, text: { title: string; comment: string }, actor: string): Promise<Review | null>;
  /** The visible reviews of a product, newest first; only the ones with that many stars when `rating` is given. */
  public abstract listVisible(productId: string, request: PageRequest, rating?: number): Promise<Page<Review>>;
  /** Takes the product row for the rest of the transaction, so reviews and the rating of one product are written one at a time. */
  public abstract lockProduct(productId: string): Promise<void>;
  /** The products of that order that the customer already reviewed. */
  public abstract productIdsReviewedInOrder(userId: string, orderId: string): Promise<string[]>;
  public abstract distribution(productId: string): Promise<number[]>;
  public abstract listAdmin(request: PageRequest, filter: AdminReviewFilter): Promise<Page<AdminReview>>;
  public abstract setHidden(id: string, hidden: boolean, actor: string): Promise<Review | null>;
  public abstract setReply(id: string, reply: string | null, actor: string): Promise<Review | null>;
}
