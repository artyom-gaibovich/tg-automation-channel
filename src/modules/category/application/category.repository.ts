import type { CategoryEntity } from '../domain/category.entity';

export type CategoryFields = Pick<CategoryEntity, 'name' | 'prompt'>;

export abstract class CategoryRepository {
  abstract create(data: CategoryFields): Promise<CategoryEntity>;
  abstract findAll(): Promise<CategoryEntity[]>;
  abstract findById(id: string): Promise<CategoryEntity>;
  abstract update(id: string, data: Partial<CategoryFields>): Promise<CategoryEntity>;
  abstract delete(id: string): Promise<CategoryEntity>;
}
