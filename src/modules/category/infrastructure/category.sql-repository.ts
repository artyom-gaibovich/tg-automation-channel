import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PostgresService } from '../../shared/persistence/postgres/postgres.service';
import { CategoryRepository, type CategoryFields } from '../application';
import type { CategoryEntity } from '../domain/category.entity';

@Injectable()
export class CategorySqlRepository extends CategoryRepository {
  constructor(private readonly postgres: PostgresService) {
    super();
  }

  async create(data: CategoryFields): Promise<CategoryEntity> {
    this.validateFields(data);
    const { rows } = await this.postgres.pool.query<CategoryEntity>(
      `INSERT INTO public."Category" (id, name, prompt)
       VALUES ($1, $2, $3)
       RETURNING id, name, prompt, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"`,
      [randomUUID(), data.name, data.prompt],
    );
    return rows[0];
  }

  async findAll(): Promise<CategoryEntity[]> {
    const { rows } = await this.postgres.pool.query<CategoryEntity>(
      `SELECT id, name, prompt, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
       FROM public."Category"`,
    );
    return rows;
  }

  async findById(id: string): Promise<CategoryEntity> {
    const row = await this.findRow(id);
    if (!row) {
      throw new NotFoundException(`Category with id ${id} not found`);
    }
    return row;
  }

  async update(id: string, data: Partial<CategoryFields>): Promise<CategoryEntity> {
    this.validateFields(data);
    const fields = (['name', 'prompt'] as const).filter((field) => data[field] !== undefined);
    if (!fields.length) {
      return this.requireWriteResult(await this.findRow(id), id);
    }
    const assignments = fields.map((field, index) => `"${field}" = $${index + 2}`);
    const { rows } = await this.postgres.pool.query<CategoryEntity>(
      `UPDATE public."Category"
       SET ${assignments.join(', ')}
       WHERE id = $1
       RETURNING id, name, prompt, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"`,
      [id, ...fields.map((field) => data[field])],
    );
    return this.requireWriteResult(rows[0], id);
  }

  async delete(id: string): Promise<CategoryEntity> {
    const { rows } = await this.postgres.pool.query<CategoryEntity>(
      `DELETE FROM public."Category"
       WHERE id = $1
       RETURNING id, name, prompt, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"`,
      [id],
    );
    return this.requireWriteResult(rows[0], id);
  }

  private async findRow(id: string): Promise<CategoryEntity | undefined> {
    const { rows } = await this.postgres.pool.query<CategoryEntity>(
      `SELECT id, name, prompt, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
       FROM public."Category"
       WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  private requireWriteResult(category: CategoryEntity | undefined, id: string): CategoryEntity {
    // The existing HTTP contract returns 500 for a missing category on PATCH and DELETE.
    if (!category) {
      throw new Error(`Category with id ${id} not found`);
    }
    return category;
  }

  private validateFields(data: Partial<CategoryFields>): void {
    // Requests with unexpected fields produced a server error before reaching the database.
    if (Object.keys(data).some((field) => field !== 'name' && field !== 'prompt')) {
      throw new Error('Unsupported category fields');
    }
  }
}
