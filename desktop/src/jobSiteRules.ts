/**
 * Decisions about job sites shown inside the app (jobSites.ts), without Electron, so they can be
 * tested: web/src/lib/apply/job-site-rules.test.ts.
 */

/** A web address as a URL, or null for anything that isn't http(s). */
export function webUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * True for an address on this computer. Shortlisted's own server, database host and control
 * server listen there, so a job site may never load or call one.
 */
export function isThisComputer(raw: string): boolean {
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return false;
  }
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (/^(?:127|0)\.\d+\.\d+\.\d+$/.test(host)) return true;
  // URL writes an IPv4 address inside IPv6 in hex: ::ffff:127.0.0.1 is [::ffff:7f00:1].
  return host === "[::1]" || host === "[::]" || /^\[::(?:ffff:)?(?:7f[0-9a-f]{2}|0):[0-9a-f]+\]$/.test(host);
}

/** Second-level names that countries sell under, as in example.co.uk and example.com.sg. */
const SHARED_SECOND_LEVEL = new Set(["ac", "co", "com", "edu", "gov", "govt", "net", "or", "org"]);

/**
 * The name a choice is remembered under: sg.linkedin.com and www.linkedin.com are both
 * "linkedin.com", and every company on myworkdayjobs.com is the same site.
 */
export function siteOf(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return host;
  const labels = host.split(".");
  const last = labels[labels.length - 1];
  const keep = last.length === 2 && SHARED_SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/**
 * The sites to remember when "Open in my browser" is pressed: the one on screen, and the job
 * link's own when that only passed the user on to it. Otherwise the next such link would open
 * inside again.
 */
export function sitesToRemember(opts: { link: URL; current: URL; movedOn: boolean }): string[] {
  const sites = [siteOf(opts.current)];
  if (!opts.movedOn) sites.push(siteOf(opts.link));
  return [...new Set(sites)];
}

/** The saved list of sites, cleaned (it comes from a file). */
export function parseSites(value: unknown): string[] {
  const list = (value as { openInBrowser?: unknown } | null)?.openInBrowser;
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((s): s is string => typeof s === "string" && s.length > 0))].sort();
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The place the page keeps free for the site, in window pixels (the page may be zoomed). */
export function parseBounds(value: unknown, zoom: number): Rect | null {
  const v = value as Partial<Record<keyof Rect, unknown>> | null;
  if (!v || typeof v !== "object") return null;
  const numbers = [v.x, v.y, v.width, v.height];
  if (!numbers.every((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0)) return null;
  const [x, y, width, height] = numbers.map((n) => Math.round(n * zoom));
  return { x, y, width, height };
}

/**
 * The user agent without the parts that name Electron and this app: sites see the browser engine
 * the page really runs in, and not which app its visitor uses to look for work.
 */
export function plainUserAgent(userAgent: string): string {
  return userAgent
    .split(" ")
    .filter((part) => !/^(?:electron|shortlisted[\w-]*|jobtrack[\w-]*)\//i.test(part))
    .join(" ");
}
