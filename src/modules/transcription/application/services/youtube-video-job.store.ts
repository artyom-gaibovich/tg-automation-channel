import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { YoutubeVideoQuality } from '../../infrastructure/youtube';

export type YoutubeVideoJobStatus = 'pending' | 'processing' | 'done' | 'error';

export interface YoutubeVideoJob {
  id: string;
  status: YoutubeVideoJobStatus;
  url: string;
  quality: YoutubeVideoQuality;
  /** Имя файла внутри uploads (появляется после успешной загрузки). */
  filename?: string;
  /** Человекочитаемое имя (заголовок + .mp4). */
  originalName?: string;
  error?: string;
  createdAt: number;
}

// Результат фоновой загрузки видео.
export interface YoutubeVideoDownloadResult {
  filename: string;
  originalName: string;
}

// Сколько держать завершённые задачи в памяти, прежде чем удалить.
const JOB_TTL_MS = 60 * 60 * 1000; // 1 час

// Сколько видео качаем одновременно. yt-dlp — отдельный процесс на задачу,
// поэтому это OS-параллелизм; ограничиваем, чтобы не забить сеть/диск.
const MAX_CONCURRENT_DOWNLOADS = Number(process.env.YT_VIDEO_CONCURRENCY) || 3;

/**
 * In-memory хранилище фоновых задач скачивания видео с YouTube с ограничением
 * одновременных загрузок. Каждая задача качается независимым процессом yt-dlp
 * (как «горутина»), но не больше MAX_CONCURRENT_DOWNLOADS за раз — остальные ждут
 * освобождения слота. Фронт заводит задачу и опрашивает её статус по jobId.
 * Для одного инстанса бэкенда этого достаточно; при масштабировании — Redis/БД.
 */
@Injectable()
export class YoutubeVideoJobStore {
  private readonly logger = new Logger(YoutubeVideoJobStore.name);
  private readonly jobs = new Map<string, YoutubeVideoJob>();

  // Простой семафор: сколько слотов свободно и очередь ожидающих.
  private available = MAX_CONCURRENT_DOWNLOADS;
  private readonly waiters: Array<() => void> = [];

  create(url: string, quality: YoutubeVideoQuality): YoutubeVideoJob {
    this.prune();
    const job: YoutubeVideoJob = {
      id: randomUUID(),
      status: 'pending',
      url,
      quality,
      createdAt: Date.now(),
    };
    this.jobs.set(job.id, job);
    return job;
  }

  get(id: string): YoutubeVideoJob | undefined {
    return this.jobs.get(id);
  }

  /**
   * Планирует фоновую загрузку: ждёт свободный слот, помечает задачу processing,
   * запускает переданную функцию и сохраняет результат/ошибку. Не блокирует
   * вызывающего — контроллер сразу отвечает jobId.
   */
  async schedule(
    id: string,
    task: () => Promise<YoutubeVideoDownloadResult>,
  ): Promise<void> {
    await this.acquire();
    try {
      const job = this.jobs.get(id);
      if (!job) return; // Задачу успели вычистить по TTL — качать некуда.
      job.status = 'processing';

      const { filename, originalName } = await task();

      const done = this.jobs.get(id);
      if (done) {
        done.status = 'done';
        done.filename = filename;
        done.originalName = originalName;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
      this.logger.error(`YouTube video job ${id} failed: ${message}`);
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
