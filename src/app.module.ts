import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FilesModule } from './modules/files/files.module';
import { TranscriptionModule } from './modules/transcription/transcription.module';
import { CategoryModule } from './modules/category/category.module';
import { AppConfigModule } from './modules/shared/config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    AppConfigModule,
    CategoryModule,
    TranscriptionModule,
    FilesModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
