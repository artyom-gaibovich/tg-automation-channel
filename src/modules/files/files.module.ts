import { Module } from '@nestjs/common';
import { FilesService } from './infrastructure/files.service';
import { FilesController } from './presentation/controllers/files.controller';
import { TranscriptionPersistenceModule } from '../transcription/infrastructure';
import { MulterModule } from '@nestjs/platform-express';
import { diskStorage } from 'multer';

@Module({
  imports: [
    MulterModule.register({
      storage: diskStorage({
        destination: './uploads',
        filename: (req, file, cb) => {
          const filename = `${Date.now()}-${file.originalname}`;
          cb(null, filename);
        },
      }),
    }),
    TranscriptionPersistenceModule,
  ],
  controllers: [FilesController],
  providers: [FilesService],
  exports: [FilesService],
})
export class FilesModule {}
