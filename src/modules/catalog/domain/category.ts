import { Audit } from '../../../common/domain/audit.js';
import { Page, PageRequest } from '../../../common/domain/page.js';

export interface CategoryMeta {
  title: string;
  keywords: string;
  description: string;
}

export interface Category extends Audit {
  id: string;
  name: string;
  code: string;
  description: string;
  image: string | null;
  featured: boolean;
  meta: CategoryMeta;
}

export type CategoryInput = Omit<Category, keyof Audit | 'id'>;

export abstract class CategoryRepository {
  public abstract list(request: PageRequest): Promise<Page<Category>>;
  public abstract listAll(): Promise<Category[]>;
  public abstract listFeatured(limit: number): Promise<Category[]>;
  public abstract findById(id: string): Promise<Category | null>;
  public abstract existingIds(ids: string[]): Promise<string[]>;
  public abstract create(input: CategoryInput, actor: string): Promise<Category>;
  public abstract update(id: string, input: CategoryInput, actor: string): Promise<Category | null>;
  public abstract delete(id: string, actor: string): Promise<boolean>;
}
