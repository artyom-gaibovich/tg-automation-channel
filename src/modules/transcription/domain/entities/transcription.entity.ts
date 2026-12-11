import type { JsonValue } from '../../../shared/types';

export type TranscriptionListItem = Pick<
  TranscriptionEntity,
  'id' | 'fileName' | 'code' | 'section' | 'order' | 'createdAt'
>;

export interface TranscriptionEntity {
  readonly id: string;
  readonly fileName: string | null;
  readonly content: JsonValue;
  readonly transcriptionText: string | null;
  readonly code: string | null;
  readonly section: string | null;
  readonly createdAt: Date;
  readonly order: number | null;
  readonly tags: string[];
}
