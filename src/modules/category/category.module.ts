import { Module } from '@nestjs/common';
import { CategoryService } from './category.service';
import { CategoryRepository } from './application';
import { CategorySqlRepository } from './infrastructure/category.sql-repository';
import { PostgresModule } from '../shared/persistence/postgres/postgres.module';
import { CategoryController } from './category.controller';

@Module({
  imports: [PostgresModule],
  controllers: [CategoryController],
  providers: [CategoryService, { provide: CategoryRepository, useClass: CategorySqlRepository }],
  exports: [CategoryService, CategoryRepository],
})
export class CategoryModule {}
