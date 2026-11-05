export const CONTENT_LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number];

/**
 * The only texts the back office may change: the free-shipping bar of the header and the words of the home page.
 * Anything not listed here (layout, labels of forms, errors…) is not editable on purpose.
 * Keep it in sync with the editor in the storefront app (`core/model/content.model.ts`).
 */
export const CONTENT_KEYS = [
  'public.announcement',
  'public.home.marquee',
  'public.home.hero_eyebrow',
  'public.home.hero_line1',
  'public.home.hero_line2',
  'public.home.hero_line3',
  'public.home.hero_subtitle',
  'public.home.hero_cta_shop',
  'public.home.hero_cta_women',
  'public.home.hero_cta_men',
  'public.home.categories_title',
  'public.home.categories_subtitle',
  'public.home.featured_title',
  'public.home.featured_subtitle',
  'public.home.women_title',
  'public.home.women_description',
  'public.home.men_title',
  'public.home.men_description',
  'public.home.see_collection',
  'public.home.new_title',
  'public.home.new_subtitle',
] as const;
export type ContentKey = (typeof CONTENT_KEYS)[number];

export const MAX_CONTENT_LENGTH = 600;

export interface ContentEntry {
  key: ContentKey;
  lang: ContentLanguage;
  value: string;
}

/** Customized texts, grouped by language and then by key: `{ es: { 'public.announcement': '…' } }`. */
export type ContentOverrides = Partial<
  Record<ContentLanguage, Partial<Record<ContentKey, string>>>
>;

export abstract class ContentRepository {
  public abstract findAll(): Promise<ContentEntry[]>;
  public abstract upsert(entry: ContentEntry, actor: string): Promise<void>;
  public abstract remove(key: ContentKey, lang: ContentLanguage): Promise<void>;
}
