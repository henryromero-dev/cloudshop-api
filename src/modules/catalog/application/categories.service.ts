import { Injectable } from '@nestjs/common';
import { Page, PageRequest } from '../../../common/domain/page.js';
import { EntityNotFoundError } from '../../../common/errors/domain.errors.js';
import { MediaService } from '../../media/application/media.service.js';
import { Category, CategoryInput, CategoryRepository } from '../domain/category.js';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly media: MediaService,
  ) {}

  public listAll(): Promise<Category[]> {
    return this.categories.listAll();
  }

  public listPage(request: PageRequest): Promise<Page<Category>> {
    return this.categories.list(request);
  }

  public listFeatured(limit: number): Promise<Category[]> {
    return this.categories.listFeatured(limit);
  }

  public async get(id: string): Promise<Category> {
    const category = await this.categories.findById(id);
    if (!category) {
      throw new EntityNotFoundError('Category', id);
    }
    return category;
  }

  public create(input: CategoryInput, actor: string): Promise<Category> {
    return this.categories.create(input, actor);
  }

  public async update(id: string, input: CategoryInput, actor: string): Promise<Category> {
    const before = await this.get(id);
    const updated = await this.categories.update(id, input, actor);
    if (!updated) {
      throw new EntityNotFoundError('Category', id);
    }
    await this.media.releaseUnused([before.image]);
    return updated;
  }

  /** Soft delete. The picture file is freed because nothing live uses it anymore. */
  public async remove(id: string, actor: string): Promise<void> {
    const before = await this.get(id);
    if (!(await this.categories.delete(id, actor))) {
      throw new EntityNotFoundError('Category', id);
    }
    await this.media.releaseUnused([before.image]);
  }
}
