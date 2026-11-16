import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles } from '../../../common/auth/decorators.js';
import { UserRole } from '../../../common/auth/roles.js';
import type { AuthenticatedUser } from '../../../common/auth/roles.js';
import { ReviewsService } from '../application/reviews.service.js';
import {
  AdminReviewsQueryDto,
  HiddenBodyDto,
  ReplyBodyDto,
  ReviewBodyDto,
  ReviewTextDto,
  ReviewsQueryDto,
} from './reviews.dto.js';
import { toPublicReview } from './public-views.js';

const WRITE_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('reviews')
@Controller('products/:productId/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get()
  public async list(@Param('productId', ParseUUIDPipe) productId: string, @Query() query: ReviewsQueryDto) {
    const { rating, ...request } = query;
    const { summary, reviews } = await this.reviews.listForProduct(productId, request, rating);
    return { summary, reviews: { ...reviews, items: reviews.items.map(toPublicReview) } };
  }

  @ApiBearerAuth()
  @Get('mine')
  public async mine(@Param('productId', ParseUUIDPipe) productId: string, @CurrentUser() user: AuthenticatedUser) {
    const { review, canReview } = await this.reviews.mine(user, productId);
    return { review: review ? toPublicReview(review) : null, canReview };
  }

  @ApiBearerAuth()
  @Throttle(WRITE_THROTTLE)
  @Put('mine')
  public async save(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() body: ReviewBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return toPublicReview(await this.reviews.save(user, productId, body));
  }
}

@ApiTags('reviews')
@ApiBearerAuth()
@Controller('orders/:orderId/reviews')
export class OrderReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** Which products of the order the signed-in customer already reviewed. */
  @Get()
  public async reviewed(@Param('orderId', ParseUUIDPipe) orderId: string, @CurrentUser() user: AuthenticatedUser) {
    return { productIds: await this.reviews.reviewedInOrder(user, orderId) };
  }
}

@ApiTags('admin / reviews')
@ApiBearerAuth()
@Roles(UserRole.Admin)
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  public list(@Query() query: AdminReviewsQueryDto) {
    const { page, pageSize, ...filter } = query;
    return this.reviews.listAdmin({ page, pageSize }, filter);
  }

  /** Correct the words of a review. Customers cannot change theirs once written. */
  @Put(':id')
  public edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviewTextDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reviews.edit(id, body, user.username);
  }

  @Put(':id/hidden')
  public setHidden(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: HiddenBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reviews.setHidden(id, body.hidden, user.username);
  }

  @Put(':id/reply')
  public reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReplyBodyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reviews.reply(id, body.reply, user.username);
  }
}
