import type { TocEntry } from '../db/types'

/**
 * Проміжний результат розбору одного файлу/розділу джерела (напр. одного XHTML з EPUB).
 * Блоки вже у внутрішньому форматі (очищений HTML).
 */
export interface Section {
  /** Перший заголовок у тексті — запасна назва розділу */
  title?: string
  blocks: string[]
  /** Кількість символів тексту в кожному блоці */
  chars: number[]
  /** id елемента → номер блоку (для посилань зі змісту на середину файлу) */
  anchors: Map<string, number>
}

/** Пункт змісту до прив'язки до розділів */
export interface RawTocEntry {
  title: string
  level: number
  /** Номер секції, на яку веде пункт */
  section: number
  anchor?: string
}

/** Повністю розібрана книжка — готова до збереження в базу */
export interface ParsedBook {
  title: string
  author: string
  language: string
  description?: string
  year?: number
  cover?: Blob
  chapters: { html: string; chars: number }[]
  chapterTitles: string[]
  toc: TocEntry[]
  images: Map<string, Blob>
  totalChars: number
  /** Лише для PDF-сканів */
  scanPages?: number
  translator?: string
}

/** Помилка з повідомленням, яке можна показати користувачу */
export class ImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportError'
  }
}

