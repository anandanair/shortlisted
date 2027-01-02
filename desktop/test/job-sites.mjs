#!/usr/bin/env node
/**
 * Tries job sites inside the desktop app, with made-up pages on this computer. No real site is
 * contacted: every name leads to the pages below. Uses a temporary data folder and demo data.
 *
 *   npm --prefix desktop ci
 *   SHORTLISTED_BUILD_TARGET=standalone npm --prefix web run build:standalone && node scripts/build-workers.mjs
 *   npm --prefix desktop run test:job-sites        (Linux without a screen: put xvfb-run -a first)
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.resolve(desktopDir, "..", "web");
const { _electron } = createRequire(path.join(webDir, "package.json"))("playwright");
const electronPath = createRequire(path.join(desktopDir, "package.json"))("electron");

/** A job of the sample data, with a tailored resume. */
const JOB_ID = "demo-gh-4417021";
const SHOTS = process.env.SHOTS_DIR;

// ---------------------------------------------------------------------------
// Made-up job sites
// ---------------------------------------------------------------------------

const page = (title, body) => `<!doctype html><title>${title}</title><h1>${title}</h1>${body}`;

/** What the sites were told about the visitor's browser. */
const userAgents = new Set();

function site(req, res) {
  userAgents.add(req.headers["user-agent"] ?? "");
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  const url = new URL(req.url, `https://${host}`);
  const html = (body, headers = {}) => {
    res.writeHead(200, { "Content-Type": "text/html", ...headers });
    res.end(body);
  };
  if (host === "go.board.test") {
    res.writeHead(302, { Location: "https://careers.acme.test/form" });
    return res.end();
  }
  switch (url.pathname) {
    case "/sign-in":
      return html(page("Signed in", ""), { "Set-Cookie": "who=me; Max-Age=86400; Path=/; Secure" });
    case "/who":
      return html(page(req.headers.cookie ?? "nobody", ""));
    case "/popup":
      return html(page("Sign-in window", `<button onclick="opener.postMessage('token','*');window.close()">ok</button>`));
    case "/guarded":
      return html(page("Guarded form", `<input id="name" autofocus><script>onbeforeunload = (e) => { e.preventDefault(); }</script>`));
    case "/file":
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=ad.bin" });
      return res.end("file");
    default:
      return html(
        page(
          `Form at ${host}`,
          `<p><label>Name <input id="name"></label></p>
           <p><a id="next" href="/second">Next page</a> <a id="tab" href="/second" target="_blank">New tab</a>
           <a id="noopener" href="/second" target="_blank" rel="noopener">New tab without a link back</a>
           <a id="mail" href="mailto:jobs@acme.test">Mail</a> <a id="download" href="/file" target="_blank">File</a></p>
           <button id="signin" onclick="onmessage=(e)=>document.title='got '+e.data;window.open('https://login.test/popup')">Sign in</button>`
        )
      );
  }
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

// ---------------------------------------------------------------------------
// The app
// ---------------------------------------------------------------------------

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shortlisted-job-sites-"));
const dataDir = path.join(tmp, "data");
fs.mkdirSync(dataDir);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try {
      last = await check();
      if (last) return last;
    } catch (err) {
      last = err;
    }
    if (Date.now() > deadline) throw new Error(`Waited too long for: ${what} (last: ${JSON.stringify(last) ?? last})`);
    await sleep(100);
  }
}

let app;
let win;
let base;

async function start(rules) {
  app = await _electron.launch({
    executablePath: electronPath,
    args: [
      desktopDir,
      `--user-data-dir=${dataDir}`,
      `--host-resolver-rules=${rules}`,
      // A proxy would look the names up itself, and reach the real sites.
      "--no-proxy-server",
      "--ignore-certificate-errors",
      ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    ],
    env: { ...process.env, SHORTLISTED_BACKGROUND_RUNS: "off", SHORTLISTED_SKIP_STARTUP_TASKS: "1", SHORTLISTED_DB_MODE: "local" },
  });
  win = await app.firstWindow();
  win.setDefaultTimeout(10_000);
  await win.waitForURL(/^http:\/\/127\.0\.0\.1/, { timeout: 60_000 });
  base = new URL(win.url()).origin;
  // What leaves the app is written down in place of opening a browser or asking a question.
  await app.evaluate(({ shell, dialog }) => {
    globalThis.opened = [];
    globalThis.questions = 0;
    globalThis.answer = 1;
    shell.openExternal = async (url) => void globalThis.opened.push(url);
    dialog.showMessageBoxSync = () => {
      globalThis.questions++;
      return globalThis.answer;
    };
  });
  await win.evaluate(() => fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"action":"enable"}' }));
}

/** The web contents that show a job site, oldest first. */
const sites = () =>
  app.evaluate(({ webContents, session }) => {
    const ses = session.fromPartition("persist:job-sites");
    return webContents
      .getAllWebContents()
      .filter((c) => c.session === ses)
      .sort((a, b) => a.id - b.id)
      .map((c) => ({ id: c.id, url: c.getURL(), title: c.getTitle() }));
  });
const inSite = (code, index = -1) =>
  app.evaluate(
    async ({ webContents, session }, [script, at]) => {
      const ses = session.fromPartition("persist:job-sites");
      const all = webContents.getAllWebContents().filter((c) => c.session === ses).sort((a, b) => a.id - b.id);
      return all.at(at).executeJavaScript(script, true);
    },
    [code, index]
  );
/** A real click, which the app tells apart from a page that moves on by itself. */
async function clickInSite(id) {
  const { x, y } = await inSite(
    `(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`
  );
  await app.evaluate(
    ({ webContents, session }, at) => {
      const ses = session.fromPartition("persist:job-sites");
      const top = webContents.getAllWebContents().filter((c) => c.session === ses).sort((a, b) => a.id - b.id).at(-1);
      top.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...at });
      top.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...at });
    },
    { x, y }
  );
}
const views = () =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].contentView.children
      .filter((v) => v.webContents && v.webContents !== BrowserWindow.getAllWindows()[0].webContents)
      .map((v) => ({ visible: v.getVisible(), bounds: v.getBounds() }))
  );
const opened = () => app.evaluate(() => globalThis.opened.splice(0));
const open = (url) => win.evaluate((u) => window.shortlistedDesktop.jobSites.open(u), url);
const bar = () => win.locator("dialog[open]");
const press = (name) => bar().getByRole("button", { name, exact: true }).first().click();
const titled = (title) => until(`the page "${title}"`, async () => (await sites()).at(-1)?.title === title);
const closed = () => until("the site to close", async () => (await sites()).length === 0 && (await bar().count()) === 0);
async function shot(name) {
  if (!SHOTS) return;
  await sleep(500);
  execFileSync("import", ["-window", "root", path.join(SHOTS, `${name}.png`)]);
}

async function step(name, run) {
  await run();
  console.log(`ok  ${name}`);
}

const ACME = "https://careers.acme.test/form";

async function main() {
  // The standalone build leaves these out; without them no page of the app would work.
  const built = path.join(webDir, ".next");
  fs.cpSync(path.join(built, "static"), path.join(built, "standalone", "web", ".next", "static"), { recursive: true });

  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=test", "-keyout", path.join(tmp, "key"), "-out", path.join(tmp, "cert")], { stdio: "ignore" });
  const secure = https.createServer({ key: fs.readFileSync(path.join(tmp, "key")), cert: fs.readFileSync(path.join(tmp, "cert")) }, site);
  const plain = http.createServer(site);
  const [securePort, plainPort] = [await listen(secure), await listen(plain)];
  const rules = `MAP plain.test 127.0.0.1:${plainPort}, MAP down.test ~NOTFOUND, MAP * 127.0.0.1:${securePort}, EXCLUDE 127.0.0.1`;
  await start(rules);

  await step("Apply and Open job post open inside, and Close returns to the same place", async () => {
    const pages = [
      ["/", /^\d?\s*Apply$/],
      [`/jobs/${JOB_ID}`, "Open job post"],
      [`/jobs/${JOB_ID}`, "Apply"],
      ["resume", "Apply"],
    ];
    let resume;
    for (const [route, name] of pages) {
      await win.goto(base + (route === "resume" ? resume : route), { waitUntil: "networkidle" });
      if (route === "/") await win.getByRole("button", { name: /^Sprint/ }).or(win.getByRole("tab", { name: /^Sprint/ })).first().click();
      if (route.startsWith("/jobs/")) {
        resume ??= await win.evaluate(async (id) => {
          const html = await (await fetch(`/jobs/${id}`)).text();
          return /\/jobs\/[\w-]+\/resumes\/[\w-]+/.exec(html)?.[0] ?? null;
        }, JOB_ID);
        // No link in the page's own text: the id is in its data.
        if (!resume) {
          const id = await win.evaluate(() => /customized_resume_id\\?":\\?"([\w-]+)/.exec(document.documentElement.innerHTML)?.[1]);
          resume = `/jobs/${JOB_ID}/resumes/${id}`;
        }
      }
      const before = win.url();
      await win.getByRole("link", { name, exact: true }).locator("visible=true").first().click();
      await until(`a site after ${name} on ${route}`, async () => (await views())[0]?.visible);
      await shot(`apply-${route.replace(/\W+/g, "-")}`);
      await press("Close");
      await closed();
      assert.equal(win.url(), before);
      assert.deepEqual(await opened(), []);
    }
  });

  await step("the bar names the site, and the site fills the window below it, also after a resize", async () => {
    await open(ACME);
    await titled("Form at careers.acme.test");
    await bar().getByText("careers.acme.test").waitFor();
    for (const [width, height] of [[1360, 880], [1024, 680]]) {
      await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s[0], s[1]), [width, height]);
      await until(`the site to fit ${width}`, async () => {
        const { bounds } = (await views())[0];
        return bounds.width === width && bounds.y > 40 && bounds.y + bounds.height === height;
      });
    }
  });

  await step("keys on the bar don't reach the page behind", async () => {
    await win.evaluate(() => addEventListener("keydown", () => (window.leaked = true)));
    await bar().getByRole("button", { name: "Close" }).focus();
    // Chromium closes a dialog at the third Escape, even one that refuses to be cancelled.
    for (let i = 0; i < 4; i++) await win.keyboard.press("Escape");
    await sleep(300);
    assert.equal(await bar().count(), 1, "the bar stays");
    assert.equal(await win.evaluate(() => window.leaked), undefined);
    assert.equal((await sites()).length, 1);
  });

  await step("Back and Reload work on the site", async () => {
    assert.equal(await bar().getByRole("button", { name: "Back" }).isDisabled(), true);
    await clickInSite("next");
    await until("the second page", async () => (await sites())[0].url.endsWith("/second"));
    await press("Back");
    await until("the first page", async () => (await sites())[0].url.endsWith("/form"));
    await inSite("document.title = 'typed'");
    await press("Reload");
    await titled("Form at careers.acme.test");
  });

  await step("new tabs stay inside, and Back returns from them", async () => {
    for (const id of ["tab", "noopener"]) {
      await clickInSite(id);
      await until(`a second tab from ${id}`, async () => (await sites()).length === 2);
      await until("only the new tab to show", async () => (await views()).map((v) => v.visible).join() === "false,true");
      await until("Back to be on", () => bar().getByRole("button", { name: "Back" }).isEnabled());
      await press("Back");
      await until("the tab to close", async () => (await sites()).length === 1 && (await views())[0].visible);
    }
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  });

  await step("a sign-in window reports back to the page that opened it", async () => {
    await clickInSite("signin");
    await titled("Sign-in window");
    await bar().getByText("login.test").waitFor();
    await inSite("document.querySelector('button').click()").catch(() => {});
    await titled("got token");
    assert.equal((await sites()).length, 1);
  });

  await step("mail links leave, files don't leave an empty tab, and a new tab gets nothing of the app", async () => {
    await clickInSite("mail");
    await until("the mail link", async () => (await opened()).includes("mailto:jobs@acme.test"));
    await app.evaluate(({ session }, dir) => {
      session.fromPartition("persist:job-sites").on("will-download", (_e, item) => item.setSavePath(`${dir}/ad.bin`));
    }, tmp);
    await clickInSite("download");
    await until("the file", () => fs.existsSync(path.join(tmp, "ad.bin")));
    await until("the empty tab to close", async () => (await sites()).length === 1);
    await clickInSite("tab");
    await until("a second tab", async () => (await sites()).length === 2 && (await sites())[1].url.endsWith("/second"));
    for (const at of [0, 1]) {
      assert.equal(await inSite("typeof window.shortlistedDesktop + typeof window.require + typeof window.process", at), "undefinedundefinedundefined");
      assert.doesNotMatch(await inSite("navigator.userAgent", at), /electron|shortlisted/i);
    }
  });

  await step("a site can't reach the app's server", async () => {
    const port = new URL(base).port;
    for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
      const tries = await inSite(`(async () => {
        const net = await fetch("http://${host}:${port}/api/system/health", { mode: "no-cors" }).then(() => "reached", () => "blocked");
        const socket = await new Promise((done) => { const s = new WebSocket("ws://${host}:${port}/"); s.onopen = () => done("reached"); s.onerror = () => done("blocked"); setTimeout(() => done("not refused"), 3000); });
        const image = await new Promise((done) => { const i = new Image(); i.onload = () => done("reached"); i.onerror = () => done("blocked"); i.src = "http://${host}:${port}/favicon.ico"; });
        return [net, socket, image].join();
      })()`);
      assert.equal(tries, "blocked,blocked,blocked", host);
    }
    await inSite(`location.href = "${base}/"`);
    await sleep(500);
    assert.ok((await sites())[1].url.startsWith("https://careers.acme.test"));
    await press("Close");
    await closed();
  });

  await step("a page with typed text asks before it closes", async () => {
    await open("https://careers.acme.test/guarded");
    await titled("Guarded form");
    await clickInSite("name");
    await press("Close");
    await until("the question", () => app.evaluate(() => globalThis.questions === 1));
    await sleep(2_500);
    assert.equal((await sites()).length, 1, "Stay keeps the page");
    await app.evaluate(() => void (globalThis.answer = 0));
    await press("Close");
    await closed();
  });

  await step("a page that can't load says so, with Reload and Open in my browser", async () => {
    await open("https://down.test/form");
    await bar().getByText("This page couldn't be opened").waitFor();
    assert.equal((await views())[0].visible, false);
    await shot("cannot-load");
    await bar().getByRole("alert").getByRole("button", { name: "Reload" }).click();
    await sleep(500);
    await bar().getByText("This page couldn't be opened").waitFor();
    await bar().getByRole("alert").getByRole("button", { name: "Open in my browser" }).click();
    await closed();
    assert.deepEqual(await opened(), ["https://down.test/form"]);
  });

  await step("Open in my browser is remembered, for a link that only passed on too", async () => {
    await open("https://go.board.test/1");
    await titled("Form at careers.acme.test");
    await press("Open in my browser");
    await closed();
    assert.deepEqual(await opened(), [ACME]);
    for (const url of ["https://www.acme.test/2", "https://go.board.test/2"]) {
      assert.equal(await open(url), true);
      assert.deepEqual(await opened(), [url]);
      assert.equal((await sites()).length, 0);
    }
  });

  await step("Settings opens the sites inside again", async () => {
    await win.goto(`${base}/settings?tab=applying`, { waitUntil: "networkidle" });
    await win.getByText("acme.test, board.test, down.test").waitFor();
    await shot("settings");
    await win.getByRole("button", { name: "Open inside again" }).click();
    await win.getByText("None. To add one").waitFor();
    await open(ACME);
    await titled("Form at careers.acme.test");
    await press("Close");
    await closed();
  });

  await step("an address the app can't show isn't opened inside", async () => {
    for (const url of [`${base}/`, "file:///etc/hosts", "javascript:1", ""]) assert.equal(await open(url), false);
    await open("http://plain.test/form");
    await bar().getByText("Not secure").waitFor();
    await press("Close");
    await closed();
  });

  await step("a site stays open when the app's page is loaded again", async () => {
    await open(ACME);
    await titled("Form at careers.acme.test");
    await win.reload();
    await bar().waitFor();
    await until("the site to show again", async () => (await views())[0]?.visible);
    await press("Close");
    await closed();
  });

  await step("a job opened from a second window of the app opens inside that window", async () => {
    const [second] = await Promise.all([
      app.waitForEvent("window"),
      win.evaluate((id) => void window.open(`/jobs/${id}`), JOB_ID),
    ]);
    second.setDefaultTimeout(10_000);
    await second.waitForLoadState("networkidle");
    await second.getByRole("link", { name: "Open job post" }).locator("visible=true").first().click();
    await second.locator("dialog[open]").waitFor();
    assert.equal(await bar().count(), 0);
    await until("one site", async () => (await sites()).length === 1);
    assert.equal(await inSite("typeof window.shortlistedDesktop"), "undefined");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close());
    await until("the site to go with its window", async () => (await sites()).length === 0);
  });

  await step("a sign-in survives a restart, and Sign out ends it", async () => {
    await open("https://careers.acme.test/sign-in");
    await titled("Signed in");
    await app.close(); // with the site still open
    await start(rules);
    await open("https://careers.acme.test/who");
    await titled("who=me");
    await press("Close");
    await closed();
    await win.goto(`${base}/settings?tab=applying`, { waitUntil: "networkidle" });
    await win.getByRole("button", { name: "Sign out of job sites" }).click();
    await win.getByRole("button", { name: "Sign out", exact: true }).click();
    await win.getByText("Signed out of job sites").waitFor();
    await open("https://careers.acme.test/who");
    await titled("nobody");
  });

  await step("no site was told about the app", () => {
    assert.ok(userAgents.size > 0);
    for (const userAgent of userAgents) assert.doesNotMatch(userAgent, /electron|shortlisted/i);
  });

  secure.close();
  plain.close();
}

const startedAt = Date.now();
try {
  await main();
  console.log(`All good (${Math.round((Date.now() - startedAt) / 1000)} s)`);
} catch (err) {
  console.error(err);
  await shot("failed").catch(() => {});
  process.exitCode = 1;
} finally {
  await app?.close().catch(() => {});
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit();
}
