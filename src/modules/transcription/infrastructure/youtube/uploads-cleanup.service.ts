import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'path';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

// Файлы старше этого возраста считаем «забытыми» и удаляем.
const MAX_AGE_MS = Number(process.env.UPLOADS_TTL_MS) || 6 * 60 * 60 * 1000; // 6 часов
// Как часто прогонять очистку.
const SWEEP_INTERVAL_MS = 60 * 60 * 1000; // 1 час

/**
 * Периодически подчищает папку uploads от временных файлов (yt-dlp, whisper и
 * т.п.), которые не были удалены штатно — например, из-за оборванной загрузки
 * или падения процесса. Обычно файл удаляется сразу после отдачи клиенту, это
 * лишь страховка от накопления «мусора». Первый проход — при старте приложения.
 */
@Injectable()
export class UploadsCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UploadsCleanupService.name);
  private timer?: NodeJS.Timeout;

  onModuleInit(): void {
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    // Не держим event loop живым только ради очистки.
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async sweep(): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(UPLOAD_DIR);
    } catch {
      // Папки ещё нет — чистить нечего.
      return;
    }

    const now = Date.now();
    let removed = 0;

    for (const name of entries) {
      const filePath = path.join(UPLOAD_DIR, name);
      try {
        const info = await stat(filePath);
        if (!info.isFile()) continue;
        if (now - info.mtimeMs <= MAX_AGE_MS) continue;

        await unlink(filePath);
        removed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Failed to remove stale upload ${name}: ${message}`);
      }
    }

    if (removed > 0) {
      this.logger.log(`Removed ${removed} stale file(s) from uploads`);
    }
  }
}
