import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PostgresService } from '../../../shared/persistence/postgres/postgres.service';
import {
  TRANSCRIPTION_SORTABLE_FIELDS,
  TranscriptionRepository,
  type CreateTranscription,
  type TranscriptionPageParams,
  type TranscriptionPatch,
} from '../../application/repositories';
import type { TranscriptionEntity, TranscriptionListItem } from '../../domain';

type TranscriptionRow = Omit<TranscriptionEntity, 'tags'> & {
  tags: (string | null)[] | null;
};

function readTags(tags: TranscriptionRow['tags']): string[] {
  return (tags ?? []).map((tag) => {
    // Older responses rejected NULL elements but represented a NULL column as an empty list.
    if (tag === null) {
      throw new Error('Transcription tags contain a null element');
    }
    return tag;
  });
}

@Injectable()
export class TranscriptionSqlRepository extends TranscriptionRepository {
  constructor(private readonly postgres: PostgresService) {
    super();
  }

  async create({ fileName, content, code, tags }: CreateTranscription): Promise<string> {
    const id = randomUUID();
    await this.postgres.pool.query(
      `INSERT INTO public."Transcribation" (id, "fileName", content, code, tags)
       VALUES ($1, $2, $3::jsonb, $4, $5::text[])`,
      [id, fileName, JSON.stringify(content), code ?? null, tags],
    );
    return id;
  }

  async findById(id: string): Promise<TranscriptionEntity> {
    const row = await this.findRow(id);
    if (!row) {
      throw new NotFoundException(`Transcription with id ${id} not found`);
    }
    return { ...row, tags: readTags(row.tags) };
  }

  async findPage({
    skip,
    take,
    orderBy,
    codes,
  }: TranscriptionPageParams): Promise<{ items: TranscriptionListItem[]; total: number }> {
    const sortField = TRANSCRIPTION_SORTABLE_FIELDS.find((field) => field === orderBy.field);
    if (!sortField) {
      throw new Error(`Unsupported transcription sort field: ${orderBy.field}`);
    }
    const direction = orderBy.direction === 'asc' ? 'ASC' : 'DESC';
    const filter = codes?.length ? codes : null;
    const client = await this.postgres.pool.connect();
    let discardClient = false;
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const { rows: items } = await client.query<TranscriptionListItem>(
        `SELECT id, "fileName", code, section, "order", "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
         FROM public."Transcribation"
         WHERE ($1::text[] IS NULL OR code = ANY($1))
         ORDER BY "${sortField}" ${direction}
         LIMIT $2 OFFSET $3`,
        [filter, take, skip],
      );
      const { rows } = await client.query<{ total: string }>(
        `SELECT count(*) AS total
         FROM public."Transcribation"
         WHERE ($1::text[] IS NULL OR code = ANY($1))`,
        [filter],
      );
      await client.query('COMMIT');
      return { items, total: Number(rows[0].total) };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discardClient = true;
      });
      throw error;
    } finally {
      client.release(discardClient);
    }
  }

  async findDistinctCodes(): Promise<string[]> {
    const { rows } = await this.postgres.pool.query<{ code: string }>(
      `SELECT DISTINCT code FROM public."Transcribation" WHERE code IS NOT NULL ORDER BY code ASC`,
    );
    return rows.map(({ code }) => code);
  }

  async updatePartial(id: string, data: TranscriptionPatch): Promise<TranscriptionEntity> {
    // The HTTP DTO accepts fractional order values. Previous writes truncated them to integers.
    const values = {
      ...data,
      order: typeof data.order === 'number' ? Math.trunc(data.order) : data.order,
    };
    const fields = (['fileName', 'code', 'section', 'order'] as const).filter(
      (field) => values[field] !== undefined,
    );
    let row: TranscriptionRow | undefined;
    if (fields.length) {
      const assignments = fields.map((field, index) => `"${field}" = $${index + 2}`);
      const { rows } = await this.postgres.pool.query<TranscriptionRow>(
        `UPDATE public."Transcribation"
         SET ${assignments.join(', ')}
         WHERE id = $1
         RETURNING id, "fileName", content, "transcriptionText", code, section,
                   "createdAt" AT TIME ZONE 'UTC' AS "createdAt", "order", tags`,
        [id, ...fields.map((field) => values[field])],
      );
      row = rows[0];
    } else {
      row = await this.findRow(id);
    }
    // PATCH has historically returned 500 for an absent transcription.
    if (!row) {
      throw new Error(`Transcription with id ${id} not found`);
    }
    return { ...row, tags: readTags(row.tags) };
  }

  async delete(id: string): Promise<void> {
    try {
      const { rows } = await this.postgres.pool.query<Pick<TranscriptionRow, 'tags'>>(
        `DELETE FROM public."Transcribation" WHERE id = $1 RETURNING tags`,
        [id],
      );
      if (rows[0]) {
        readTags(rows[0].tags);
        return;
      }
    } catch {
      // Preserve the existing DELETE response when the database operation or row decoding fails.
    }
    throw new NotFoundException(`Transcription with id ${id} not found`);
  }

  private async findRow(id: string): Promise<TranscriptionRow | undefined> {
    const { rows } = await this.postgres.pool.query<TranscriptionRow>(
      `SELECT id, "fileName", content, "transcriptionText", code, section,
              "createdAt" AT TIME ZONE 'UTC' AS "createdAt", "order", tags
       FROM public."Transcribation"
       WHERE id = $1`,
      [id],
    );
    return rows[0];
  }
}
