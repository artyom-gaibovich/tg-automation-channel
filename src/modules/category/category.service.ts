import { Injectable } from '@nestjs/common';
import { CategoryRepository } from './application';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoryService {
  constructor(private readonly categories: CategoryRepository) {}

  create(createCategoryDto: CreateCategoryDto) {
    return this.categories.create(createCategoryDto);
  }

  findAll() {
    return this.categories.findAll();
  }

  findOne(id: string) {
    return this.categories.findById(id);
  }

  update(id: string, updateCategoryDto: UpdateCategoryDto) {
    return this.categories.update(id, updateCategoryDto);
  }

  remove(id: string) {
    return this.categories.delete(id);
  }
}
