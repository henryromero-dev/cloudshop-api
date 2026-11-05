import { Injectable } from '@nestjs/common';
import {
  ContentEntry,
  ContentKey,
  ContentLanguage,
  ContentOverrides,
  ContentRepository,
} from '../domain/content.js';

@Injectable()
export class ContentService {
  constructor(private readonly content: ContentRepository) {}

  public async overrides(): Promise<ContentOverrides> {
    const result: ContentOverrides = {};
    for (const entry of await this.content.findAll()) {
      (result[entry.lang] ??= {})[entry.key] = entry.value;
    }
    return result;
  }

  /** Saves the text, or goes back to the default one when the text is blank. */
  public async set(
    key: ContentKey,
    lang: ContentLanguage,
    value: string,
    actor: string,
  ): Promise<ContentOverrides> {
    const text = value.trim();
    if (text) {
      const entry: ContentEntry = { key, lang, value: text };
      await this.content.upsert(entry, actor);
    } else {
      await this.content.remove(key, lang);
    }
    return this.overrides();
  }
}
