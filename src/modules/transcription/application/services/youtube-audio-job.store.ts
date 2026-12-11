import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

export type YoutubeAudioJobStatus = 'pending' | 'processing' | 'done' | 'error';

/**
 * stream — временная загрузка в uploads, отдаётся потоком в браузер и удаляется.
 * save — сохранение в постоянную папку downloads без удаления (пользователь
 * забирает файл с диска сам).
 */
export type YoutubeAudioJobMode = 'stream' | 'save';

export interface YoutubeAudioJob {
  id: string;
  status: YoutubeAudioJobStatus;
  mode: YoutubeAudioJobMode;
  url: string;
  /** Заголовок видео, если известен заранее (из разворачивания плейлиста). */
  title?: string;
  /** Имя файла внутри uploads (появляется после успешной загрузки, режим stream). */
  filename?: string;
  /** Человекочитаемое имя (заголовок + .mp3). */
  originalName?: string;
  /** Абсолютный путь к сохранённому файлу (режим save). */
  savedPath?: string;
  error?: string;
  createdAt: number;
}

// Результат фоновой загрузки аудио.
export interface YoutubeAudioDownloadResult {
  /** Имя файла внутри uploads (режим stream). */
  filename?: string;
  originalName: string;
  /** Абсолютный путь к сохранённому файлу (режим save). */
  savedPath?: string;
}

// Сколько держать завершённые задачи в памяти, прежде чем удалить.
const JOB_TTL_MS = 60 * 60 * 1000; // 1 час

// Сколько аудио качаем одновременно. yt-dlp — отдельный процесс на задачу,
// поэтому это OS-параллелизм; ограничиваем, чтобы не забить сеть/диск.
const MAX_CONCURRENT_DOWNLOADS = Number(process.env.YT_AUDIO_CONCURRENCY) || 3;

/**
 * In-memory хранилище фоновых задач скачивания аудио с YouTube с ограничением
 * одновременных загрузок. Каждая задача качается независимым процессом yt-dlp
 * (как «горутина»), но не больше MAX_CONCURRENT_DOWNLOADS за раз — остальные ждут
 * освобождения слота. Фронт заводит задачи (в т.ч. пачкой из плейлиста) и
 * опрашивает их статусы по jobId. Для одного инстанса бэкенда этого достаточно;
 * при масштабировании — Redis/БД.
 */
@Injectable()
export class YoutubeAudioJobStore {
  private readonly logger = new Logger(YoutubeAudioJobStore.name);
  private readonly jobs = new Map<string, YoutubeAudioJob>();

  // Простой семафор: сколько слотов свободно и очередь ожидающих.
  private available = MAX_CONCURRENT_DOWNLOADS;
  private readonly waiters: Array<() => void> = [];

  create(
    url: string,
    mode: YoutubeAudioJobMode = 'stream',
    title?: string,
  ): YoutubeAudioJob {
    this.prune();
    const job: YoutubeAudioJob = {
      id: randomUUID(),
      status: 'pending',
      mode,
      url,
      title,
      createdAt: Date.now(),
    };
    this.jobs.set(job.id, job);
    return job;
  }

  get(id: string): YoutubeAudioJob | undefined {
    return this.jobs.get(id);
  }

  /**
   * Планирует фоновую загрузку: ждёт свободный слот, помечает задачу processing,
   * запускает переданную функцию и сохраняет результат/ошибку. Не блокирует
   * вызывающего — контроллер сразу отвечает jobId(-ами).
   */
  async schedule(
    id: string,
    task: () => Promise<YoutubeAudioDownloadResult>,
  ): Promise<void> {
    await this.acquire();
    try {
      const job = this.jobs.get(id);
      if (!job) return; // Задачу успели вычистить по TTL — качать некуда.
      job.status = 'processing';

      const { filename, originalName, savedPath } = await task();

      const done = this.jobs.get(id);
      if (done) {
        done.status = 'done';
        done.filename = filename;
        done.originalName = originalName;
        done.savedPath = savedPath;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
      this.logger.error(`YouTube audio job ${id} failed: ${message}`);
      const failed = this.jobs.get(id);
      if (failed) {
        failed.status = 'error';
        failed.error = message;
      }
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.available > 0) {
      this.available -= 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  private release(): void {
    const next = this.waiters.shift();
    if (next) {
      // Слот сразу переходит следующему в очереди.
      next();
    } else {
      this.available += 1;
    }
  }

  private prune(): void {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      // Не трогаем ещё выполняющиеся задачи, даже если они старые.
      const finished = job.status === 'done' || job.status === 'error';
      if (finished && now - job.createdAt > JOB_TTL_MS) {
        this.jobs.delete(id);
      }
    }
  }
}
