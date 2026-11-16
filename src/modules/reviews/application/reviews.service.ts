import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { BusinessRuleError, EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { UnitOfWork } from '../../../common/domain/unit-of-work.js';
import { Product, ProductRepository } from '../../catalog/domain/product.js';
import { OrderRepository } from '../../orders/domain/order.js';
import {
  AdminReview,
  AdminReviewFilter,
  RatingSummary,
  Review,
  ReviewDraft,
  ReviewRepository,
  shortName,
  summarize,
  variantsBought,
} from '../domain/review.js';

export interface ProductReviews {
  summary: RatingSummary;
  reviews: Page<Review>;
}

export interface MyReview {
  review: Review | null;
  canReview: boolean;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly reviews: ReviewRepository,
    private readonly products: ProductRepository,
    private readonly orders: OrderRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  public async listForProduct(productId: string, request: PageRequest, rating?: number): Promise<ProductReviews> {
    await this.requirePublished(productId);
    const distribution = await this.reviews.distribution(productId);
    const reviews = await this.reviews.listVisible(productId, request, rating);
    return { summary: summarize(distribution), reviews };
  }

  public async mine(user: AuthenticatedUser, productId: string): Promise<MyReview> {
    await this.requirePublished(productId);
    const written = await this.reviews.listByUserAndProduct(user.id, productId);
    const delivered = await this.orders.listDeliveredWith(user.id, productId);
    const pending = delivered.filter((order) => !written.some((review) => review.orderId === order.id));
    return { review: written[0] ?? null, canReview: pending.length > 0 };
  }

  public async save(user: AuthenticatedUser, productId: string, draft: ReviewDraft): Promise<Review> {
    const product = await this.requirePublished(productId);
    return this.unitOfWork.run(async () => {
      await this.reviews.lockProduct(productId);
      const delivered = await this.orders.listDeliveredWith(user.id, productId);
      if (delivered.length === 0) {
        throw new BusinessRuleError('Only a customer who received the product can review it', 'review_not_received');
      }
      const written = await this.reviews.listByUserAndProduct(user.id, productId);
      const [order] = delivered.filter((candidate) => !written.some((review) => review.orderId === candidate.id));
      if (!order) {
        throw new BusinessRuleError('Every purchase of this product was already reviewed', 'review_already_written');
      }
      const details = order.shipping?.details;
      const authorName = details ? shortName(details.firstName, details.lastName) : '';
      const clean = { rating: draft.rating, title: draft.title.trim(), comment: draft.comment.trim(), authorName };
      const variants = variantsBought(order.items, productId, product.variants);
      const saved = await this.reviews.create({ ...clean, productId, userId: user.id, orderId: order.id, variants }, user.username);
      await this.refreshRating(productId);
      return saved;
    });
  }

  /** The products of the order that the customer already reviewed, so the order can say so. */
  public reviewedInOrder(user: AuthenticatedUser, orderId: string): Promise<string[]> {
    return this.reviews.productIdsReviewedInOrder(user.id, orderId);
  }

  public listAdmin(request: PageRequest, filter: AdminReviewFilter): Promise<Page<AdminReview>> {
    return this.reviews.listAdmin(request, filter);
  }

  public async setHidden(id: string, hidden: boolean, actor: string): Promise<Review> {
    const current = await this.reviews.findById(id);
    if (!current) {
      throw new EntityNotFoundError('Review', id);
    }
    return this.unitOfWork.run(async () => {
      await this.reviews.lockProduct(current.productId);
      const review = await this.reviews.setHidden(id, hidden, actor);
      if (!review) {
        throw new EntityNotFoundError('Review', id);
      }
      await this.refreshRating(review.productId);
      return review;
    });
  }

  public async edit(id: string, text: { title: string; comment: string }, actor: string): Promise<Review> {
    const review = await this.reviews.setText(id, { title: text.title.trim(), comment: text.comment.trim() }, actor);
    if (!review) {
      throw new EntityNotFoundError('Review', id);
    }
    return review;
  }

  public async reply(id: string, text: string | null, actor: string): Promise<Review> {
    const review = await this.reviews.setReply(id, text?.trim() || null, actor);
    if (!review) {
      throw new EntityNotFoundError('Review', id);
    }
    return review;
  }

  private async requirePublished(productId: string): Promise<Product> {
    const product = await this.products.findById(productId);
    if (!product?.published) {
      throw new EntityNotFoundError('Product', productId);
    }
    return product;
  }

  private async refreshRating(productId: string): Promise<void> {
    const { average, count } = summarize(await this.reviews.distribution(productId));
    await this.products.updateRating(productId, average, count);
  }
}
