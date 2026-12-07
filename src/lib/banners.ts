/**
 * Home-page banners (shown on the website and in the app) and the pop-up that opens with the website. What an admin may save, and how a
 * banner stands right now. The customer site reads the same `banners` collection (GET /api/banners and /api/popup-banner there);
 * a pop-up is a banner with placement 'popup' (older banners have no placement and are header banners).
 */
export type BannerLinkType = 'none' | 'category' | 'url';
export type BannerPlacement = 'header' | 'popup';
export type BannerStatus = 'live' | 'scheduled' | 'ended' | 'off';

export interface BannerInput {
  title: string;
  subtitle: string;
  imageUrl: string;
  linkType: BannerLinkType;
  categoryId: string;
  url: string;
  active: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  /** how long the banner stays on show before the carousel moves to the next one */
  durationSeconds: number;
  placement: BannerPlacement;
  /** pop-up only: days it stays hidden after a customer closes it */
  hideDays?: number;
}

export const APP_STORE_URL = 'https://apps.apple.com/us/app/id6767141830';
/** One link for both phones (the customer site sends an iPhone to the App Store and an Android phone to Google Play); a new pop-up starts with it. */
export const APP_LINK_URL = 'https://www.nikfoods.com/app';
export const DEFAULT_HIDE_DAYS = 30;
export const MIN_HIDE_DAYS = 1;
export const MAX_HIDE_DAYS = 365;
export const MAX_BANNERS = 20;
export const TITLE_MAX = 60;
export const SUBTITLE_MAX = 100;
export const DEFAULT_DURATION_SECONDS = 5;
export const MIN_DURATION_SECONDS = 2;
export const MAX_DURATION_SECONDS = 60;

const isHttps = (v: string) => /^https:\/\/[^\s]+$/i.test(v);
const dateOrNull = (v: unknown): Date | null | 'bad' => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(String(v));
  return Number.isFinite(d.getTime()) ? d : 'bad';
};

/** Checks what the admin typed. Returns the cleaned banner or a plain sentence saying what is wrong. */
export function validateBanner(body: unknown): { ok: true; value: BannerInput } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const title = String(b.title ?? '').trim();
  const subtitle = String(b.subtitle ?? '').trim();
  const imageUrl = String(b.imageUrl ?? '').trim();
  const linkType = (b.linkType === 'category' || b.linkType === 'url' ? b.linkType : 'none') as BannerLinkType;
  const categoryId = String(b.categoryId ?? '').trim();
  const url = String(b.url ?? '').trim();
  const placement: BannerPlacement = b.placement === 'popup' ? 'popup' : 'header';

  if (placement === 'popup' && linkType === 'category') return { ok: false, error: 'A popup can open a web page or nothing' };
  if (!imageUrl) return { ok: false, error: 'Add a picture' };
  if (!isHttps(imageUrl) || imageUrl.length > 600) return { ok: false, error: 'The picture address is not valid' };
  if (title.length > TITLE_MAX) return { ok: false, error: `The title can be ${TITLE_MAX} characters` };
  if (subtitle.length > SUBTITLE_MAX) return { ok: false, error: `The line under the title can be ${SUBTITLE_MAX} characters` };
  if (linkType === 'category' && !/^[a-f0-9]{24}$/i.test(categoryId)) return { ok: false, error: 'Choose a category' };
  if (linkType === 'url' && (!isHttps(url) || url.length > 500)) return { ok: false, error: 'The web link must start with https://' };
  const startsAt = dateOrNull(b.startsAt);
  const endsAt = dateOrNull(b.endsAt);
  if (startsAt === 'bad' || endsAt === 'bad') return { ok: false, error: 'A date is not valid' };
  if (startsAt && endsAt && startsAt.getTime() >= endsAt.getTime()) return { ok: false, error: 'The end must be after the start' };
  let durationSeconds = DEFAULT_DURATION_SECONDS;
  if (b.durationSeconds !== undefined && b.durationSeconds !== null && b.durationSeconds !== '') {
    const n = Number(b.durationSeconds);
    if (!Number.isInteger(n) || n < MIN_DURATION_SECONDS || n > MAX_DURATION_SECONDS) return { ok: false, error: `How long a banner stays can be ${MIN_DURATION_SECONDS} to ${MAX_DURATION_SECONDS} seconds` };
    durationSeconds = n;
  }
  let hideDays: number | undefined;
  if (placement === 'popup') {
    hideDays = DEFAULT_HIDE_DAYS;
    if (b.hideDays !== undefined && b.hideDays !== null && b.hideDays !== '') {
      const n = Number(b.hideDays);
      if (!Number.isInteger(n) || n < MIN_HIDE_DAYS || n > MAX_HIDE_DAYS) return { ok: false, error: `Days hidden after closing can be ${MIN_HIDE_DAYS} to ${MAX_HIDE_DAYS}` };
      hideDays = n;
    }
  }

  return {
    ok: true,
    value: {
      placement,
      ...(hideDays !== undefined ? { hideDays } : {}),
      title,
      subtitle,
      imageUrl,
      linkType,
      categoryId: linkType === 'category' ? categoryId : '',
      url: linkType === 'url' ? url : '',
      active: b.active === false ? false : true,
      startsAt,
      endsAt,
      durationSeconds,
    },
  };
}

/** Where a banner stands at `now`: Live (customers see it), Scheduled (starts later), Ended, or Off (switched off). */
export function bannerStatus(b: { active?: boolean; startsAt?: Date | string | null; endsAt?: Date | string | null }, now: Date = new Date()): BannerStatus {
  if (b.active === false) return 'off';
  const start = b.startsAt ? new Date(b.startsAt).getTime() : null;
  const end = b.endsAt ? new Date(b.endsAt).getTime() : null;
  if (start !== null && Number.isFinite(start) && now.getTime() < start) return 'scheduled';
  if (end !== null && Number.isFinite(end) && now.getTime() > end) return 'ended';
  return 'live';
}

/** The banner ids in the order they should now have (a moved one first moved to `to`); ids not in the list are left out. */
export function moveId(ids: string[], id: string, to: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const out = ids.slice();
  out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, id);
  return out;
}
