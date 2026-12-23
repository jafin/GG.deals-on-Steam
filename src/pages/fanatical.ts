import { getPrices } from '../api';
import { renderPriceHistory } from '../components/PriceHistory';
import type { AppData } from '../types';

const PRODUCT_PATH_RE = /^\/[^/]+\/(?:game|dlc)\/([^/]+)\/?$/;
const ANCHOR_SELECTOR = '.ProductHeader__details .PriceContainer';
const BOX_CLASS = 'ggdeals_fanatical';

function currentSlug(): string | undefined {
  return PRODUCT_PATH_RE.exec(location.pathname)?.[1];
}

function parseSteamAppId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('steam' in data)) return null;
  const { steam } = data;
  if (typeof steam !== 'object' || steam === null || !('type' in steam) || !('id' in steam)) return null;
  return steam.type === 'app' && typeof steam.id === 'number' ? String(steam.id) : null;
}

async function fetchSteamAppId(slug: string): Promise<string | null> {
  const response = await fetch(`${location.origin}/api/products-group/${slug}/en`);
  if (!response.ok) return null;
  return parseSteamAppId(await response.json());
}

async function lookUpApp(slug: string): Promise<AppData | undefined> {
  const id = await fetchSteamAppId(slug);
  return id ? (await getPrices([id]))?.[id] : undefined;
}

// Fanatical can rebuild the header during navigation, which discards a box whose lookup is still running.
const pendingLookups = new Map<string, Promise<AppData | undefined>>();

function shareLookup(slug: string): Promise<AppData | undefined> {
  const pending = pendingLookups.get(slug);
  if (pending) return pending;
  const lookup = lookUpApp(slug).finally(() => pendingLookups.delete(slug));
  pendingLookups.set(slug, lookup);
  return lookup;
}

async function fillBox(box: HTMLElement, slug: string) {
  try {
    const app = await shareLookup(slug);
    if (!box.isConnected || currentSlug() !== slug) return;
    // Editions share a Steam app ID, so the box names the game that GG.deals priced.
    renderPriceHistory(app, box, app?.title);
  } catch (error) {
    console.warn('[GG.deals on Steam] Fanatical price lookup failed', error);
  }
}

function sync() {
  const slug = currentSlug();
  let box = document.querySelector<HTMLElement>(`.${BOX_CLASS}`);
  if (box && box.dataset.slug !== slug) {
    box.remove();
    box = null;
  }
  if (box || !slug) return;

  const anchor = document.querySelector(ANCHOR_SELECTOR);
  if (!anchor) return;

  // Inserted before the fetch, so later mutations find it and do not request again.
  const container = document.createElement('div');
  container.className = BOX_CLASS;
  container.dataset.slug = slug;
  anchor.after(container);
  void fillBox(container, slug);
}

export function initFanatical() {
  sync();
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
}
