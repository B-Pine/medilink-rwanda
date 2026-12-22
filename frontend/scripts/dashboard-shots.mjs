/**
 * Screenshots of the signed-in patient dashboard against the MSW mocks (dev tool, not a test).
 *
 *   pnpm dev:mock                       # patient-web on http://localhost:5174
 *   node scripts/dashboard-shots.mjs after [--pages overview,queue] [--widths 390,1440]
 *        [--themes light,dark] [--lang en] [--scenario called,remote] [--motion]
 *
 * Writes `shots/dashboard/<set>/<page>-<width>-<theme>[-<lang>][-<scenario>].png`. Scenarios are
 * mock-only states (packages/api-client/src/mocks, cookie `ml_mock_scenario`): `called`,
 * `remote`, `closed`, `empty`, `busy`. Reduced motion is emulated unless `--motion` is given, so a
 * shot never catches an animation half-way.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const set = args[0] && !args[0].startsWith("--") ? args[0] : "after";
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};
const flag = (name) => args.includes(`--${name}`);

const BASE = process.env.BASE_URL ?? "http://localhost:5174";
const EMAIL = "patient@medilink.test";
const PASSWORD = "MediLink-demo-2026";

const ALL_PAGES = {
  overview: { path: "/dashboard" },
  appointments: { path: "/dashboard/appointments" },
  "appointments-past": { path: "/dashboard/appointments", click: "Past" },
  "appointment-detail": { from: "/dashboard/appointments", link: /\/dashboard\/appointments\/./ },
  queue: { path: "/dashboard/queue" },
  tracker: { from: "/dashboard/queue", link: /\/dashboard\/queue\/./ },
  book: { path: "/dashboard/book/kigali-clinic" },
  "book-when": {
    path: "/dashboard/book/kigali-clinic",
    steps: ["who", "what"],
  },
  // sheets: Keza's upcoming visit (reschedulable in the mocks); viewport shots of the open sheet
  reschedule: {
    from: "/dashboard/appointments",
    linkText: "Keza",
    sheet: /^(Reschedule|Hindura isaha|Déplacer)$/,
  },
  "reschedule-review": {
    from: "/dashboard/appointments",
    linkText: "Keza",
    sheet: /^(Reschedule|Hindura isaha|Déplacer)$/,
    chooseTime: true,
  },
  cancel: {
    from: "/dashboard/appointments",
    linkText: "Keza",
    sheet: /^(Cancel appointment|Hagarika gahunda|Annuler le rendez-vous)$/,
  },
  inbox: { path: "/dashboard/notifications" },
  // the header bell, open (viewport shot)
  bell: { path: "/dashboard", menu: /^Notifications, / },
  review: { path: "/dashboard/dev/states" },
  records: { path: "/dashboard/records" },
  medications: { path: "/dashboard/medications" },
  documents: { path: "/dashboard/documents" },
  bills: { path: "/dashboard/bills" },
  help: { path: "/dashboard/help" },
  settings: { path: "/dashboard/settings" },
  family: { path: "/dashboard/family" },
};

const pages = option("pages", "overview,appointments,appointment-detail,queue,tracker,book")
  .split(",")
  .filter((name) => ALL_PAGES[name]);
const widths = option("widths", set === "before" ? "390,1440" : "360,390,768,1280,1440")
  .split(",")
  .map(Number);
const themes = option("themes", "light,dark").split(",");
const lang = option("lang", "en");
const scenario = option("scenario", "");
const out = resolve(import.meta.dirname, "..", "shots", "dashboard", set);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();

async function context(width, theme) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 900 },
    deviceScaleFactor: width < 768 ? 2 : 1,
    locale: "en-GB",
    timezoneId: "Africa/Kigali",
    reducedMotion: flag("motion") ? "no-preference" : "reduce",
    colorScheme: theme === "dark" ? "dark" : "light",
  });
  await ctx.addInitScript(
    ([language, mode]) => {
      window.localStorage.setItem("medilink.language", language);
      window.localStorage.setItem("medilink.theme", mode);
    },
    [lang, theme],
  );
  if (scenario)
    await ctx.addCookies([
      {
        name: "ml_mock_scenario",
        value: encodeURIComponent(JSON.stringify(scenario)),
        url: BASE,
      },
    ]);
  return ctx;
}

async function signIn(page) {
  await page.goto(`${BASE}/login`);
  await page.locator("input[type=email], input[autocomplete=username]").first().fill(EMAIL);
  await page.locator("button[type=submit]").first().click();
  const password = page.locator("input[type=password]").first();
  await password.waitFor();
  await password.fill(PASSWORD);
  await page.locator("button[type=submit]").first().click();
  await page.waitForURL(/\/dashboard/);
}

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(900);
}

async function open(page, spec) {
  if (spec.path) await page.goto(`${BASE}${spec.path}`);
  if (spec.from) {
    await page.goto(`${BASE}${spec.from}`);
    await settle(page);
    // lists load after the shell: wait for a matching link before reading hrefs
    await page
      .waitForFunction(
        (pattern) =>
          [...document.querySelectorAll("main a")].some((a) =>
            new RegExp(pattern).test(a.getAttribute("href") ?? ""),
          ),
        (spec.link ?? /\/dashboard\/appointments\/./).source,
        { timeout: 20000 },
      )
      .catch(() => undefined);
    const href = spec.linkText
      ? await page.locator("main a", { hasText: spec.linkText }).first().getAttribute("href")
      : await page
          .locator("main a")
          .evaluateAll(
            (links, pattern) =>
              links
                .map((a) => a.getAttribute("href"))
                .find((h) => h && new RegExp(pattern).test(h)),
            spec.link.source,
          );
    if (!href) throw new Error(`no link ${spec.link} on ${spec.from}`);
    await page.goto(`${BASE}${href}`);
  }
  await settle(page);
  if (spec.click) {
    await page.getByRole("button", { name: spec.click, exact: true }).first().click();
    await settle(page);
  }
  if (spec.sheet) {
    await page.getByRole("button", { name: spec.sheet }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await settle(page);
    if (spec.chooseTime) {
      // the second group is the day's free times (the first is the week of days)
      await dialog.getByRole("group").last().getByRole("button").first().click();
      await dialog.locator("dl").waitFor();
      await settle(page);
    }
  }
  if (spec.menu) {
    await page.getByRole("button", { name: spec.menu }).first().click();
    await page.getByRole("menu").waitFor();
    await settle(page);
  }
  if (spec.steps) {
    await page.locator("main button[aria-pressed]").first().click();
    await page.getByRole("button", { name: /^Continue$|^Komeza$|^Continuer$/ }).click();
    await settle(page);
    await page.locator("main button[aria-pressed]").first().click();
    await page.getByRole("button", { name: /^Continue$|^Komeza$|^Continuer$/ }).click();
    await settle(page);
  }
}

/**
 * Full-page shots with fixed bars where they belong: the viewport grows to the page's height (so
 * the phone tab bar sits at the bottom, not half-way down), then goes back.
 */
async function shoot(page, file, width, spec = {}) {
  const height = width < 768 ? 844 : 900;
  if (spec.sheet || spec.menu) {
    await page.screenshot({ path: file });
    return;
  }
  const full = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.max(height, Math.min(full, 8000)) });
  await page.waitForTimeout(250);
  await page.screenshot({ path: file });
  await page.setViewportSize({ width, height });
}

let count = 0;
for (const theme of themes) {
  for (const width of widths) {
    const ctx = await context(width, theme);
    const page = await ctx.newPage();
    await signIn(page);
    for (const name of pages) {
      try {
        await open(page, ALL_PAGES[name]);
        const suffix = [lang !== "en" ? lang : null, scenario ? scenario.replace(/,/g, "+") : null]
          .filter(Boolean)
          .map((part) => `-${part}`)
          .join("");
        const file = resolve(out, `${name}-${width}-${theme}${suffix}.png`);
        await shoot(page, file, width, ALL_PAGES[name]);
        count += 1;
        console.log("saved", file);
      } catch (error) {
        console.error("failed", name, width, theme, error.message);
      }
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`${count} screenshots in ${out}`);
