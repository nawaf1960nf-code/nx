import { expect, test } from "@playwright/test";
import { quiet } from "../helpers";

/**
 * AUD-02 — pages generated at run time lose the hash-pinned CSP.
 * Any path /library/<anything> that was not built is rendered by the server on first request and cached
 * WITHOUT the <meta data-matn-csp> tag (tools/csp-hashes.mjs only patches build output). From the second
 * request on, that URL runs under the header policy alone: script-src 'self' 'unsafe-inline'.
 * Run against the plain production build (see README.md in this folder).
 */

const unbuilt = () => `/library/audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

test("a not-prebuilt /library/<id> keeps the hash-pinned policy after the server has generated it", async ({ request }) => {
  const path = unbuilt();
  const first = await (await request.get(path)).text();
  expect(first, "first hit is the prebuilt fallback shell").toContain("data-matn-csp");
  await new Promise((r) => setTimeout(r, 1500)); // the server finishes generating the page in the background
  const second = await request.get(path);
  expect(second.status()).toBe(200);
  expect(await second.text(), "second hit: page generated at run time has no meta policy").toContain("data-matn-csp");
});

test("an injected inline script does not run on a not-prebuilt /library/<id>", async ({ page, request }) => {
  await quiet(page);
  const path = unbuilt();
  await request.get(path);
  await new Promise((r) => setTimeout(r, 1500));
  await request.get(path);
  await page.goto(path);
  const ran = await page.evaluate(() => {
    const s = document.createElement("script");
    s.textContent = "window.__auditInline = 1";
    document.body.appendChild(s);
    const d = document.createElement("div");
    d.innerHTML = '<img src="data:image/png;base64,AA" onerror="window.__auditHandler = 1">';
    document.body.appendChild(d);
    return new Promise<{ inline: boolean; handler: boolean }>((resolve) =>
      setTimeout(() => {
        const w = window as unknown as { __auditInline?: number; __auditHandler?: number };
        resolve({ inline: w.__auditInline === 1, handler: w.__auditHandler === 1 });
      }, 500),
    );
  });
  expect(ran, "inline script / inline event handler executed: CSP gave no protection on this URL").toEqual({ inline: false, handler: false });
});

test("control: the same injection is blocked on a prebuilt page", async ({ page }) => {
  await quiet(page);
  await page.goto("/library/chest-press-machine");
  const ran = await page.evaluate(() => {
    const s = document.createElement("script");
    s.textContent = "window.__auditInline = 1";
    document.body.appendChild(s);
    return new Promise<boolean>((resolve) => setTimeout(() => resolve((window as unknown as { __auditInline?: number }).__auditInline === 1), 300));
  });
  expect(ran).toBe(false);
});
