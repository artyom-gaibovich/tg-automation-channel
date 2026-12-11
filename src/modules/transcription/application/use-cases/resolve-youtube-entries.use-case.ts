import { Injectable } from '@nestjs/common';
import { YoutubeDownloaderService } from '../../infrastructure/youtube';
import { UseCasePort } from '../ports';

/**
 * Разворачивает ссылку YouTube в список видео: для плейлиста — все его ролики,
 * для одиночного видео — список из одного элемента. Используется перед тем, как
 * завести по фоновой задаче на каждое видео для скачивания аудио.
 */
@Injectable()
export class ResolveYoutubeEntriesUseCase {
  constructor(private readonly youtubeDownloader: YoutubeDownloaderService) {}

  async execute(
    input: UseCasePort.ResolveYoutubeEntries.Input,
  ): Promise<UseCasePort.ResolveYoutubeEntries.Output> {
    const entries = await this.youtubeDownloader.resolveEntries(input.url);
    return { entries };
  }
}
