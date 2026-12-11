import { Module, Provider } from '@nestjs/common';

import {
  CategoryRepository,
  DeleteTranscriptionUseCase,
  GetTranscriptionUseCase,
  ListTranscriptionUseCase,
  GeneratePromptUseCase,
  TranscribeYoutubeUseCase,
  DownloadYoutubeAudioUseCase,
  ResolveYoutubeEntriesUseCase,
  DownloadYoutubeVideoUseCase,
  TranscriptionRepository,
  UpdateTranscriptionUseCase,
  YoutubeJobStore,
  YoutubeVideoJobStore,
  YoutubeAudioJobStore,
} from './application';
import {
  CategoryPrismaRepository,
  TranscriptionPrismaRepository,
  YoutubeDownloaderService,
  UploadsCleanupService,
} from './infrastructure';
import {
  GetTranscriptionFormatter,
  JsonGetTranscriptionFormatter,
  TranscriptionController,
} from './presentation';
import { FilesModule } from '../files/files.module';

const application: Provider[] = [
  GeneratePromptUseCase,
  ListTranscriptionUseCase,
  GetTranscriptionUseCase,
  UpdateTranscriptionUseCase,
  DeleteTranscriptionUseCase,
  TranscribeYoutubeUseCase,
  DownloadYoutubeAudioUseCase,
  ResolveYoutubeEntriesUseCase,
  DownloadYoutubeVideoUseCase,
  YoutubeJobStore,
  YoutubeVideoJobStore,
  YoutubeAudioJobStore,
];
const infrastructure: Provider[] = [
  YoutubeDownloaderService,
  UploadsCleanupService,
  {
    provide: CategoryRepository,
    useClass: CategoryPrismaRepository,
  },
  {
    provide: TranscriptionRepository,
    useClass: TranscriptionPrismaRepository,
  },
  {
    provide: GetTranscriptionFormatter,
    useClass: JsonGetTranscriptionFormatter,
  },
];

@Module({
  imports: [FilesModule],
  providers: [...infrastructure, ...application],
  controllers: [TranscriptionController],
})
export class TranscriptionModule {}
