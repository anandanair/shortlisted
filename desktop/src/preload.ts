import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("shortlistedDesktop", {
  isDesktop: true,
  installUpdate: (opts?: { version?: string; tag?: string }) =>
    ipcRenderer.invoke("shortlisted:install-update", opts),
  onUpdateProgress: (cb: (p: { percent: number }) => void) => {
    const listener = (_event: unknown, p: { percent: number }) => cb(p);
    ipcRenderer.on("shortlisted:update-progress", listener);
    return () => {
      ipcRenderer.removeListener("shortlisted:update-progress", listener);
    };
  },
  getSchedulerStatus: () => ipcRenderer.invoke("shortlisted:scheduler-status"),
  setLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke("shortlisted:set-launch-at-login", enabled),
  runPipelineNow: () => ipcRenderer.invoke("shortlisted:run-pipeline"),
  /** Brings the main window back (it may be hidden in the tray), e.g. after a notification click. */
  showWindow: () => ipcRenderer.invoke("shortlisted:show-window"),
  /** The app's resolved colors, saved so the next launch's loading screen matches (windowTheme.ts). */
  reportTheme: (theme: {
    dark: boolean;
    background: string;
    foreground: string;
    muted: string;
    primary: string;
  }) => ipcRenderer.send("shortlisted:report-theme", theme),
  /** Job sites shown inside the window (jobSites.ts). */
  jobSites: {
    /** False when the address can't be shown by the app or opened in the browser. */
    open: (url: string) => ipcRenderer.invoke("shortlisted:job-site-open", url),
    getState: () => ipcRenderer.invoke("shortlisted:job-site-state"),
    onState: (cb: (state: unknown) => void) => {
      const listener = (_event: unknown, state: unknown) => cb(state);
      ipcRenderer.on("shortlisted:job-site-state", listener);
      return () => {
        ipcRenderer.removeListener("shortlisted:job-site-state", listener);
      };
    },
    /** Where the site goes in the window, in CSS pixels. */
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
      ipcRenderer.send("shortlisted:job-site-bounds", bounds),
    back: () => ipcRenderer.send("shortlisted:job-site-back"),
    reload: () => ipcRenderer.send("shortlisted:job-site-reload"),
    close: () => ipcRenderer.send("shortlisted:job-site-close"),
    /** Goes on in the browser, and remembers that for the site. */
    openInBrowser: () => ipcRenderer.send("shortlisted:job-site-browser"),
    getSitesInBrowser: () => ipcRenderer.invoke("shortlisted:job-sites-in-browser"),
    resetSitesInBrowser: () => ipcRenderer.invoke("shortlisted:job-sites-reset"),
    signOut: () => ipcRenderer.invoke("shortlisted:job-sites-sign-out"),
  },
  /** Used only by the startup loading screen (loading/loading.html); main ignores other pages. */
  startup: {
    getState: () => ipcRenderer.invoke("shortlisted:startup-state"),
    onState: (cb: (state: { status: "loading" | "error"; message?: string }) => void) => {
      const listener = (_event: unknown, state: { status: "loading" | "error"; message?: string }) =>
        cb(state);
      ipcRenderer.on("shortlisted:startup-state", listener);
      return () => {
        ipcRenderer.removeListener("shortlisted:startup-state", listener);
      };
    },
    retry: () => ipcRenderer.send("shortlisted:startup-retry"),
    openLog: () => ipcRenderer.send("shortlisted:startup-open-log"),
    quit: () => ipcRenderer.send("shortlisted:startup-quit"),
  },
});
