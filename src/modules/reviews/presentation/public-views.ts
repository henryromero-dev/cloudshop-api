import type { Review } from '../domain/review.js';

export type PublicReview = Pick<Review, 'id' | 'variants' | 'authorName' | 'rating' | 'title' | 'comment' | 'reply' | 'repliedAt' | 'createdAt'>;

export const toPublicReview = (review: Review): PublicReview => ({
  id: review.id,
  variants: review.variants,
  authorName: review.authorName,
  rating: review.rating,
  title: review.title,
  comment: review.comment,
  reply: review.reply,
  repliedAt: review.repliedAt,
  createdAt: review.createdAt,
});
