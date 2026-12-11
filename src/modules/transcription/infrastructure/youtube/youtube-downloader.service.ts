import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'fs';
import path from 'path';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

// Постоянная папка для «скачать себе»: файлы кладутся с человекочитаемым именем
// и НЕ удаляются после отдачи (в отличие от uploads). Путь настраивается env-ой.
const DOWNLOADS_DIR = process.env.YT_DOWNLOADS_DIR?.trim() || path.join(process.cwd(), 'downloads');

export interface DownloadedYoutubeFile {
  /** Имя файла внутри папки uploads (то, что ожидает whisper/FilesService). */
  filename: string;
  /** Человекочитаемое имя (заголовок видео с YouTube). */
  originalName: string;
}

export interface SavedYoutubeFile {
  /** Абсолютный путь к сохранённому файлу в постоянной папке downloads. */
  savedPath: string;
  /** Человекочитаемое имя файла (то, что видит пользователь на диске). */
  originalName: string;
}

/** Одно видео, полученное при разворачивании ссылки (видео или плейлист). */
export interface YoutubeEntry {
  /** Прямая ссылка на видео (watch?v=...), пригодная для download(). */
  url: string;
  /** Заголовок видео, если yt-dlp смог его получить (иначе undefined). */
  title?: string;
}

/**
 * Пресеты качества для скачивания видео. 'best' — максимально доступное,
 * остальные ограничивают высоту кадра сверху (yt-dlp сам выберет лучший
 * поток, влезающий в ограничение).
 */
export type YoutubeVideoQuality = 'best' | '1080' | '720' | '480' | '360';

export const YOUTUBE_VIDEO_QUALITIES: YoutubeVideoQuality[] = [
  'best',
  '1080',
  '720',
  '480',
  '360',
];

/**
 * Обёртка вокруг yt-dlp (аналог ytdl.sh). Скачивает аудиодорожку видео с YouTube
 * в папку uploads в формате mp3, пригодном для транскрибации через whisper.
 */
@Injectable()
export class YoutubeDownloaderService {
  private readonly logger = new Logger(YoutubeDownloaderService.name);

  async download(url: string): Promise<DownloadedYoutubeFile> {
    mkdirSync(UPLOAD_DIR, { recursive: true });

    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const outputTemplate = path.join(UPLOAD_DIR, `yt-${uniqueSuffix}.%(ext)s`);

    // Один вызов yt-dlp: скачиваем аудио (bestaudio → mp3) и одновременно
    // печатаем заголовок. Префикс стадии (after_move:) у --print не включает
    // режим симуляции, поэтому файл реально скачивается. Один вызов вместо
    // двух — значит и macOS Keychain спрашивает доступ к кукам один раз, а не два.
    const stdout = await this.run([
      ...this.authArgs(),
      '-f',
      'bestaudio/best',
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--no-playlist',
      '--no-simulate',
      '--print',
      'after_move:%(title)s',
      '-o',
      outputTemplate,
      url,
    ]);

    const title = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || 'youtube-video';

    // Из-за --audio-format mp3 расширение итогового файла детерминировано.
    const filename = `yt-${uniqueSuffix}.mp3`;

    this.logger.log(`Downloaded YouTube audio to ${filename} (title: ${title})`);

    return {
      filename,
      originalName: `${title}.mp3`,
    };
  }

  /**
   * Скачивает аудио в постоянную папку downloads с человекочитаемым именем
   * (по заголовку видео) и НЕ удаляет файл — чтобы пользователь мог забрать его
   * с диска (например, перенести на телефон). yt-dlp сам санитизирует имя под ОС
   * и при коллизии добавит суффикс; итоговый путь берём из --print filepath.
   */
  async downloadAudioToFolder(url: string): Promise<SavedYoutubeFile> {
    mkdirSync(DOWNLOADS_DIR, { recursive: true });

    const outputTemplate = path.join(DOWNLOADS_DIR, '%(title)s.%(ext)s');

    const stdout = await this.run([
      ...this.authArgs(),
      '-f',
      'bestaudio/best',
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--no-playlist',
      '--no-simulate',
      // Печатаем реальный итоговый путь после конвертации/перемещения.
      '--print',
      'after_move:filepath',
      '-o',
      outputTemplate,
      url,
    ]);

    const savedPath = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '';
    const originalName = savedPath ? path.basename(savedPath) : 'youtube-audio.mp3';

    this.logger.log(`Saved YouTube audio to ${savedPath}`);

    return { savedPath, originalName };
  }

  /**
   * Разворачивает ссылку в список видео. Если это плейлист — вернёт все его
   * видео; если одиночное видео — список из одного элемента. Работает в режиме
   * симуляции (--flat-playlist), т.е. ничего не качает, только читает метаданные,
   * поэтому дёшево. Каждый элемент затем качается отдельной задачей.
   */
  async resolveEntries(url: string): Promise<YoutubeEntry[]> {
    // Разделитель между id и заголовком в одной строке --print (в заголовках
    // табуляция практически не встречается).
    const SEP = '\t';

    const stdout = await this.run([
      ...this.authArgs(),
      '--flat-playlist',
      '--print',
      `%(id)s${SEP}%(title)s`,
      url,
    ]);

    const entries = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [id, ...titleParts] = line.split(SEP);
        const title = titleParts.join(SEP).trim();
        return {
          url: `https://www.youtube.com/watch?v=${id}`,
          // yt-dlp печатает "NA", если поле недоступно.
          title: title && title !== 'NA' ? title : undefined,
        };
      })
      .filter((entry) => Boolean(entry.url) && !entry.url.endsWith('='));

    this.logger.log(`Resolved ${entries.length} entr(ies) from ${url}`);

    return entries;
  }

  /**
   * Скачивает видео целиком (видео+аудио) с YouTube в mp4. Качество задаётся
   * пресетом: 'best' — максимально доступное, иначе ограничиваем высоту кадра.
   * Итоговый контейнер всегда mp4 (--merge-output-format mp4), поэтому
   * расширение файла детерминировано.
   */
  async downloadVideo(
    url: string,
    quality: YoutubeVideoQuality = 'best',
  ): Promise<DownloadedYoutubeFile> {
    mkdirSync(UPLOAD_DIR, { recursive: true });

    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const outputTemplate = path.join(UPLOAD_DIR, `yt-video-${uniqueSuffix}.%(ext)s`);

    const stdout = await this.run([
      ...this.authArgs(),
      '-f',
      this.videoFormat(quality),
      '--merge-output-format',
      'mp4',
      '--no-playlist',
      '--no-simulate',
      '--print',
      'after_move:%(title)s',
      '-o',
      outputTemplate,
      url,
    ]);

    const title = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || 'youtube-video';

    // Из-за --merge-output-format mp4 итоговое расширение детерминировано.
    const filename = `yt-video-${uniqueSuffix}.mp4`;

    this.logger.log(
      `Downloaded YouTube video to ${filename} (quality: ${quality}, title: ${title})`,
    );

    return {
      filename,
      originalName: `${title}.mp4`,
    };
  }

  /**
   * Строит выражение -f для yt-dlp по пресету качества. Берём лучший video-поток
   * (при необходимости с ограничением высоты) + лучший audio, с деградацией до
   * best, если раздельных потоков нет.
   */
  private videoFormat(quality: YoutubeVideoQuality): string {
    if (quality === 'best') {
      return 'bestvideo*+bestaudio/best';
    }
    return `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
  }

  /**
   * YouTube всё чаще требует аутентификацию для серверных загрузок
   * ("Sign in to confirm you're not a bot"). Позволяем передать cookies
   * через переменные окружения:
   *   YTDLP_COOKIES_FROM_BROWSER — например "chrome", "safari", "firefox"
   *   YTDLP_COOKIES_FILE — путь к экспортированному cookies.txt
   */
  private authArgs(): string[] {
    const browser = process.env.YTDLP_COOKIES_FROM_BROWSER?.trim();
    if (browser) {
      return ['--cookies-from-browser', browser];
    }

    const cookiesFile = process.env.YTDLP_COOKIES_FILE?.trim();
    if (cookiesFile) {
      return ['--cookies', cookiesFile];
    }

    return [];
  }

  private run(args: string[]): Promise<string> {
    // Позволяем указать путь к конкретному бинарнику yt-dlp
    // (например /opt/homebrew/bin/yt-dlp), если системный устарел.
    const bin = process.env.YTDLP_PATH?.trim() || 'yt-dlp';

    return new Promise((resolve, reject) => {
      const child = spawn(bin, args, { cwd: process.cwd() });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      child.on('error', (error) => {
        this.logger.error(`Failed to spawn yt-dlp: ${error.message}`);
        reject(
          new InternalServerErrorException('yt-dlp не найден. Установите его: brew install yt-dlp'),
        );
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
          return;
        }
        this.logger.error(`yt-dlp exited with code ${code}: ${stderr}`);
        reject(new InternalServerErrorException('Не удалось скачать видео с YouTube'));
      });
    });
  }
}
