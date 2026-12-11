import { Module } from '@nestjs/common';
import { PostgresModule } from '../../../shared/persistence/postgres/postgres.module';
import { TranscriptionRepository } from '../../application/repositories';
import { TranscriptionSqlRepository } from './transcription.sql-repository';

@Module({
  imports: [PostgresModule],
  providers: [{ provide: TranscriptionRepository, useClass: TranscriptionSqlRepository }],
  exports: [TranscriptionRepository],
})
export class TranscriptionPersistenceModule {}
