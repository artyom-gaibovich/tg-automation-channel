import { Module, Provider } from '@nestjs/common';

import {
  DeleteTranscriptionUseCase,
  GetTranscriptionUseCase,
  ListTranscriptionUseCase,
  GeneratePromptUseCase,
  TranscribeYoutubeUseCase,
  DownloadYoutubeAudioUseCase,
  ResolveYoutubeEntriesUseCase,
  DownloadYoutubeVideoUseCase,
  UpdateTranscriptionUseCase,
  YoutubeJobStore,
  YoutubeVideoJobStore,
  YoutubeAudioJobStore,
} from './application';
import {
  TranscriptionPersistenceModule,
  YoutubeDownloaderService,
  UploadsCleanupService,
} from './infrastructure';
import {
  GetTranscriptionFormatter,
  JsonGetTranscriptionFormatter,
  TranscriptionController,
} from './presentation';
import { CategoryModule } from '../category/category.module';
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
    provide: GetTranscriptionFormatter,
    useClass: JsonGetTranscriptionFormatter,
  },
];

@Module({
  imports: [CategoryModule, FilesModule, TranscriptionPersistenceModule],
  providers: [...infrastructure, ...application],
  controllers: [TranscriptionController],
})
export class TranscriptionModule {}
