import { Injectable } from '@nestjs/common';
import { YoutubeDownloaderService } from '../../infrastructure/youtube';
import { UseCasePort } from '../ports';

/**
 * Скачивает видео (видео+аудио) с YouTube через yt-dlp в mp4 выбранного качества
 * и возвращает имя файла для последующей отдачи пользователю. Аналог
 * DownloadYoutubeAudioUseCase, но для полного видео вместо аудиодорожки.
 */
@Injectable()
export class DownloadYoutubeVideoUseCase {
  constructor(private readonly youtubeDownloader: YoutubeDownloaderService) {}

  async execute(
    input: UseCasePort.DownloadYoutubeVideo.Input,
  ): Promise<UseCasePort.DownloadYoutubeVideo.Output> {
    const { url, quality } = input;

    const { filename, originalName } = await this.youtubeDownloader.downloadVideo(url, quality);

    return { filename, originalName };
  }
}
