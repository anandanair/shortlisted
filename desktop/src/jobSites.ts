import fs from "fs";
import path from "path";
import { dialog, session, shell, WebContentsView, type BrowserWindow, type Session } from "electron";
import {
  isThisComputer,
  parseBounds,
  parseSites,
  plainUserAgent,
  siteOf,
  sitesToRemember,
  webUrl,
  type Rect,
} from "./jobSiteRules";

/**
 * Job sites inside the app. The web app draws the bar around the site
 * (web/src/components/desktop/JobSiteHost.tsx) and says where the site goes; this file owns the
 * site itself: a browser view on top of the window, with its own sign-ins and no way to reach
 * Shortlisted (no preload script, no Node, no addresses on this computer).
 */

/** Cookies and sign-ins of job sites. Kept in the app's data folder, apart from the app's own. */
const PARTITION = "persist:job-sites";
const SITES_FILE = "job-sites.json";
/** New tabs a site may have open at once. */
const MAX_TABS = 10;
/** How long a page may take to answer whether it can be closed. */
const CLOSE_TIMEOUT_MS = 2_000;

const SITE_PREFERENCES = {
  partition: PARTITION,
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webviewTag: false,
} as const;

/** What the bar around the site shows. Null: no site is open. */
export interface JobSiteState {
  url: string;
  host: string;
  secure: boolean;
  canGoBack: boolean;
  loading: boolean;
  failed: boolean;
}

interface Tab {
  view: WebContentsView;
  /** The address that didn't load, while that is what the user looks at. */
  failedUrl: string | null;
  /** Set while closing: the user chose to stay on the page. */
  onStay: (() => void) | null;
}

let jobSession: Session | null = null;

function getJobSession(): Session {
  if (jobSession) return jobSession;
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(plainUserAgent(ses.getUserAgent()));
  // Every request, also from frames, workers and redirects.
  ses.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: isThisComputer(details.url) });
  });
  // Electron allows everything unless told otherwise. Camera, location, notifications and opening
  // other programs stay off; "Open in my browser" is there for a site that needs them.
  const allowed = new Set(["clipboard-sanitized-write", "storage-access", "top-level-storage-access"]);
  ses.setPermissionRequestHandler((_contents, permission, callback) => callback(allowed.has(permission)));
  ses.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
  jobSession = ses;
  return ses;
}

/** Writes sign-ins to disk now: Chromium does it every 30 seconds, and quitting can be sooner. */
export async function saveSignIns(): Promise<void> {
  await jobSession?.cookies.flushStore().catch(() => {});
}

export async function signOutOfJobSites(): Promise<void> {
  const ses = getJobSession();
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  await saveSignIns();
}

export function sitesOpenedInBrowser(metaDir: string): string[] {
  try {
    return parseSites(JSON.parse(fs.readFileSync(path.join(metaDir, SITES_FILE), "utf8")));
  } catch {
    return []; // none chosen yet
  }
}

export function saveSitesOpenedInBrowser(metaDir: string, sites: string[]): void {
  fs.writeFileSync(path.join(metaDir, SITES_FILE), JSON.stringify({ openInBrowser: sites }));
}

/** The job site of one app window. */
export class JobSites {
  /** The site, then the tabs and sign-in windows it opened. The last one is on screen. */
  private tabs: Tab[] = [];
  private link: URL | null = null;
  /** The user clicked or typed on the site, and it went to another page after that. */
  private touched = false;
  private movedOn = false;
  private bounds: Rect | null = null;

  constructor(
    private readonly win: BrowserWindow,
    private readonly metaDir: () => string
  ) {
    // The page that draws the bar is going away: hide the site until the next one makes room.
    win.webContents.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      this.bounds = null;
      this.update();
    });
    win.on("closed", () => {
      for (const tab of this.tabs) if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
      this.tabs = [];
    });
  }

  /** Opens a job's address here, or in the browser when the user chose that for its site. */
  async open(raw: unknown): Promise<boolean> {
    const url = webUrl(raw);
    if (!url || isThisComputer(url.href)) return false;
    if (sitesOpenedInBrowser(this.metaDir()).includes(siteOf(url))) {
      await shell.openExternal(url.href);
      return true;
    }
    // A second click on the same link.
    if (this.tabs.length > 0 && this.link?.href === url.href) return true;
    if (!(await this.close())) return true;

    this.link = url;
    this.touched = false;
    this.movedOn = false;
    getJobSession();
    const view = this.addTab(new WebContentsView({ webPreferences: SITE_PREFERENCES }));
    // A failure is shown through did-fail-load.
    view.webContents.loadURL(url.href).catch(() => {});
    view.webContents.focus();
    return true;
  }

  state(): JobSiteState | null {
    const tab = this.top();
    if (!tab) return null;
    const contents = tab.view.webContents;
    const url = this.currentUrl();
    return {
      url: url?.href ?? "",
      host: url?.hostname ?? "",
      secure: url?.protocol === "https:",
      canGoBack: this.tabs.length > 1 || contents.navigationHistory.canGoBack(),
      loading: contents.isLoadingMainFrame(),
      failed: tab.failedUrl !== null,
    };
  }

  setBounds(value: unknown): void {
    this.bounds = parseBounds(value, this.win.webContents.getZoomFactor());
    this.layout();
  }

  /** The page before this one; on the first page of a new tab, the page that opened it. */
  async back(): Promise<void> {
    const tab = this.top();
    if (!tab) return;
    const history = tab.view.webContents.navigationHistory;
    if (history.canGoBack()) history.goBack();
    else if (this.tabs.length > 1) await this.closeTab(tab);
  }

  reload(): void {
    const tab = this.top();
    if (!tab) return;
    if (tab.failedUrl) tab.view.webContents.loadURL(tab.failedUrl).catch(() => {});
    else tab.view.webContents.reload();
  }

  /** Closes the site with its tabs. False when a page asked first and the user stays on it. */
  async close(): Promise<boolean> {
    for (let tab = this.top(); tab; tab = this.top()) {
      if (!(await this.closeTab(tab))) return false;
    }
    return true;
  }

  /** Goes on in the user's browser, now and for later jobs on this site. */
  async openInBrowser(): Promise<void> {
    const current = this.currentUrl();
    if (!current || !this.link) return;
    const sites = sitesToRemember({ link: this.link, current, movedOn: this.movedOn });
    if (!(await this.close())) return;
    try {
      saveSitesOpenedInBrowser(
        this.metaDir(),
        parseSites({ openInBrowser: [...sitesOpenedInBrowser(this.metaDir()), ...sites] })
      );
    } catch (err) {
      console.error("[Shortlisted Desktop] Couldn't remember the job site:", err);
    }
    await shell.openExternal(current.href);
  }

  private top(): Tab | undefined {
    return this.tabs[this.tabs.length - 1];
  }

  /** The address on screen. A new tab can be blank at first: then the page that opened it. */
  private currentUrl(): URL | null {
    for (const tab of [...this.tabs].reverse()) {
      const url = webUrl(tab.failedUrl ?? tab.view.webContents.getURL());
      if (url) return url;
    }
    return this.link;
  }

  private addTab(view: WebContentsView): WebContentsView {
    const tab: Tab = { view, failedUrl: null, onStay: null };
    const contents = view.webContents;
    const isFirst = this.tabs.length === 0;
    const update = () => this.update();

    // Sites without a background of their own expect a white page.
    view.setBackgroundColor("#ffffff");
    view.setVisible(false);
    this.tabs.push(tab);
    this.win.contentView.addChildView(view);

    contents.on("did-start-loading", update);
    contents.on("did-stop-loading", update);
    contents.on("did-navigate-in-page", update);
    contents.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      tab.failedUrl = null;
      if (this.touched) this.movedOn = true;
      update();
    });
    contents.on("did-navigate", update);
    contents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
      // -3: stopped, for example by a download or the next click.
      if (!isMainFrame || code === -3) return;
      tab.failedUrl = url;
      update();
    });
    contents.on("render-process-gone", () => {
      tab.failedUrl = contents.getURL() || this.link?.href || "";
      update();
    });
    contents.on("input-event", (_event, input) => {
      if (input.type === "mouseDown" || input.type === "keyDown" || input.type === "rawKeyDown") this.touched = true;
    });

    contents.on("will-navigate", (details) => {
      if (this.leavesTheSite(details.url)) details.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      const blank = url === "" || url.startsWith("about:blank");
      if (!blank && this.leavesTheSite(url)) return { action: "deny" };
      if (this.tabs.length >= MAX_TABS) return { action: "deny" };
      return {
        action: "allow",
        overrideBrowserWindowOptions: { webPreferences: SITE_PREFERENCES },
        // Shown here in place of a window of its own. It stays linked to the page that opened it,
        // which sign-in windows need to report back.
        createWindow: (options) => {
          const child = this.addTab(new WebContentsView(options));
          this.update();
          child.webContents.focus();
          return child.webContents;
        },
      };
    });

    // The page asks before it is left, mostly because of a half-filled form. Without this,
    // Electron stays on the page and says nothing.
    contents.on("will-prevent-unload", (event) => {
      const choice = dialog.showMessageBoxSync(this.win, {
        type: "question",
        message: "Leave this page?",
        detail: "What you typed on it may be lost.",
        buttons: ["Leave", "Stay"],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (choice === 0) event.preventDefault();
      else tab.onStay?.();
    });

    // The app's menu would reload Shortlisted behind the site.
    contents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const key = input.key.toLowerCase();
      const isMac = process.platform === "darwin";
      if (key === "f5" || (key === "r" && (isMac ? input.meta : input.control))) {
        event.preventDefault();
        this.reload();
      } else if (isMac ? key === "[" && input.meta : key === "arrowleft" && input.alt) {
        event.preventDefault();
        void this.back();
      }
    });

    // A new tab that only downloads a file has nothing to show.
    const onDownload = (_event: unknown, _item: unknown, source: Electron.WebContents | undefined) => {
      if (!isFirst && source === contents && !webUrl(contents.getURL())) void this.closeTab(tab);
    };
    const ses = contents.session;
    ses.on("will-download", onDownload);

    contents.once("destroyed", () => {
      ses.off("will-download", onDownload);
      this.tabs = this.tabs.filter((other) => other !== tab);
      if (this.win.isDestroyed()) return;
      this.win.contentView.removeChildView(view);
      this.update();
      const next = this.top();
      if (next) next.view.webContents.focus();
      else {
        this.win.webContents.focus();
        void saveSignIns();
      }
    });
    return view;
  }

  /** Mail and phone links go to the user's own program. Nothing else may leave the web. */
  private leavesTheSite(raw: string): boolean {
    if (/^(?:mailto|tel):/i.test(raw)) {
      shell.openExternal(raw).catch(() => {});
      return true;
    }
    return !webUrl(raw) || isThisComputer(raw);
  }

  private closeTab(tab: Tab): Promise<boolean> {
    const contents = tab.view.webContents;
    if (contents.isDestroyed()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const force = setTimeout(() => {
        if (!contents.isDestroyed()) contents.close();
      }, CLOSE_TIMEOUT_MS);
      const finish = (closed: boolean) => {
        clearTimeout(force);
        tab.onStay = null;
        resolve(closed);
      };
      tab.onStay = () => finish(false);
      contents.once("destroyed", () => finish(true));
      contents.close({ waitForBeforeUnload: true });
    });
  }

  private layout(): void {
    const top = this.top();
    for (const tab of this.tabs) {
      const visible = tab === top && this.bounds !== null && tab.failedUrl === null;
      if (visible && this.bounds) tab.view.setBounds(this.bounds);
      tab.view.setVisible(visible);
    }
  }

  private update(): void {
    if (this.win.isDestroyed()) return;
    this.layout();
    this.win.webContents.send("shortlisted:job-site-state", this.state());
  }
}
