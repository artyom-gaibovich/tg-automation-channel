import type { TranscriptionEntity, TranscriptionListItem } from '../../domain';
import type { JsonValue } from '../../../shared/types';
import type {
  YoutubeEntry,
  YoutubeVideoQuality,
} from '../../infrastructure/youtube';

export declare namespace UseCasePort {
  namespace GetTranscription {
    export interface Input {
      transcriptionId: string;
      categoryId: string;
      language: 'ru';
      topic_tags: string[];
      audience_level: 'beginner' | 'middle';
      variants: number;
    }

    export interface Output {
      title: string | null;
      topic_tags: string[];
      transcription: JsonValue;
      audience_level: 'beginner' | 'middle';
      language: 'ru';
      variants: number;
      prompt: string | null;
    }
  }

  namespace GetTranscriptionList {
    export interface Input {
      page: number;
      size: number;
      sort?: string;
      codes?: string[];
    }

    export interface Output {
      content: TranscriptionListItem[];
      page: number;
      size: number;
      totalElements: number;
      totalPages: number;
      codes: string[];
    }
  }

  namespace GetOneTranscription {
    export interface Input {
      transcriptionId: string;
      textOnly?: boolean;
    }

    export type Output = TranscriptionEntity;
  }

  namespace UpdateTranscription {
    export interface Input {
      id: string;
      data: {
        fileName?: string;
        content?: JsonValue;
        section?: string;
        code?: string;
      };
    }

    export type Output = TranscriptionEntity;
  }

  namespace DeleteTranscription {
    export interface Input {
      id: string;
    }

    export type Output = void;
  }

  namespace TranscribeYoutube {
    export interface Input {
      url: string;
      code: string;
      seoTags: string[];
    }

    export interface Output {
      id: string;
      filename: string;
      result: string;
    }
  }

  namespace DownloadYoutubeAudio {
    export interface Input {
      url: string;
      /**
       * true — сохранить в постоянную папку downloads с человекочитаемым именем
       * и не удалять (пользователь заберёт файл с диска сам). false/undefined —
       * обычная временная загрузка в uploads для отдачи потоком.
       */
      saveToFolder?: boolean;
    }

    export interface Output {
      /** Имя файла внутри папки uploads (только для режима потоковой отдачи). */
      filename?: string;
      /** Человекочитаемое имя файла (заголовок видео + .mp3). */
      originalName: string;
      /** Абсолютный путь к сохранённому файлу (только для режима saveToFolder). */
      savedPath?: string;
    }
  }

  namespace ResolveYoutubeEntries {
    export interface Input {
      url: string;
    }

    export interface Output {
      entries: YoutubeEntry[];
    }
  }

  namespace DownloadYoutubeVideo {
    export interface Input {
      url: string;
      quality: YoutubeVideoQuality;
    }

    export interface Output {
      /** Имя файла внутри папки uploads. */
      filename: string;
      /** Человекочитаемое имя файла (заголовок видео + .mp4). */
      originalName: string;
    }
  }
}
