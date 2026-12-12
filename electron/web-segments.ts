import type { WebContents } from 'electron';
import { maxSiteImages } from '../shared/candidate-profile';
import { imageByteSize, materialLimits } from '../shared/materials';
import type { WebCoverage } from '../shared/vacancy';

// These functions execute in Chromium's isolated world and have no external dependencies.
function scrollPanel(top?: number) {
  const root = document.scrollingElement!;
  const containers = new Set<Element>([root]);
  for (const main of document.querySelectorAll('main,[role=main],article')) {
    for (let e: Element | null = main; e && e !== root; e = e.parentElement) {
      if (
        e.clientHeight >= innerHeight * 0.45 &&
        e.clientWidth >= innerWidth * 0.4 &&
        /auto|scroll/.test(getComputedStyle(e).overflowY)
      )
        containers.add(e);
    }
  }
  const target = [...containers].sort(
    (a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight),
  )[0];
  if (top !== undefined) target.scrollTo({ top, behavior: 'instant' });
  return { top: target.scrollTop, height: target.clientHeight, end: target.scrollHeight };
}

async function waitForViewport(first: boolean, images: boolean) {
  const start = performance.now();
  let changed = start;
  const observer = new MutationObserver(() => {
    changed = performance.now();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'class', 'hidden'],
  });
  const visible = (el: Element) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.height > 0 &&
      rect.width > 0 &&
      rect.top < innerHeight &&
      rect.bottom > 0 &&
      rect.left < innerWidth &&
      rect.right > 0
    );
  };
  try {
    const minimum = images ? (first ? 1100 : 850) : first ? 550 : 300;
    do {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const now = performance.now();
      if (now - start < minimum || now - changed < 220 || document.readyState === 'loading')
        continue;
      if (
        images &&
        (document.fonts.status === 'loading' ||
          Array.from(document.images).some(
            (img) => !!img.currentSrc && !img.complete && visible(img),
          ) ||
          document.getAnimations().some((a) => {
            const e = a.effect;
            return (
              e instanceof KeyframeEffect &&
              e.target instanceof Element &&
              visible(e.target) &&
              a.playState === 'running' &&
              Number.isFinite(e.getComputedTiming().endTime)
            );
          }))
      )
        continue;
      // Bound the compositor wait too: a minimized/occluded guest may not issue rAF.
      await Promise.race([
        new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        new Promise<void>((r) => setTimeout(r, 120)),
      ]);
      return true;
    } while (performance.now() - start < 3300);
    return false;
  } finally {
    observer.disconnect();
  }
}

export async function captureWebSegments(
  wc: WebContents,
  options: {
    images: boolean;
    vacancy?: boolean;
    check: () => Promise<void>;
    readText: () => Promise<void>;
    maskScreenshot?: () => Promise<() => Promise<void>>;
  },
) {
  const run = (code: string) => wc.executeJavaScriptInIsolatedWorld(999, [{ code }]);
  const scroll = (top?: number): Promise<ReturnType<typeof scrollPanel>> =>
    run('(' + scrollPanel.toString() + ')(' + (top ?? '') + ')');
  const origin = await scroll();
  const images: string[] = [];
  let coverage: WebCoverage = 'partial';
  let settled = true,
    size = 0,
    next = 0,
    previous = -1;
  const maximumScreens = options.vacancy ? materialLimits.vacancyScreens : maxSiteImages;
  const deadline = Date.now() + (options.vacancy ? 100000 : 52000);
  try {
    await options.check();
    await options.readText();
    for (let i = 0; i < maximumScreens && Date.now() < deadline; i++) {
      await options.check();
      await scroll(next);
      const ready = await run(
        '(' + waitForViewport.toString() + ')(' + (i === 0) + ',' + options.images + ')',
      );
      settled = settled && !!ready;
      await options.check();
      const view = await scroll();
      if (view.height <= 0 || view.top <= previous) break;
      await options.readText();
      if (options.images) {
        await options.check();
        const restore = await options.maskScreenshot?.();
        const shot = await (async () => {
          try { return await wc.capturePage(undefined, { stayHidden: true, stayAwake: true }); }
          finally { await restore?.(); }
        })();
        await options.check();
        if (shot.isEmpty()) break;
        const image = 'data:image/jpeg;base64,' + shot.toJPEG(76).toString('base64');
        const bytes = options.vacancy ? imageByteSize(image) : image.length;
        if (options.vacancy ? size + bytes > materialLimits.imageBytes : image.length > 2000000 || size + bytes > 12000000) break;
        images.push(image);
        size += bytes;
      }
      previous = view.top;
      let extent = await scroll();
      if (extent.top + extent.height >= extent.end - 2) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        await options.check();
        extent = await scroll();
        if (extent.end === view.end && extent.top + extent.height >= extent.end - 2) {
          await options.readText();
          coverage = settled ? 'complete' : 'partial';
          break;
        }
      }
      next = view.top + Math.max(1, Math.floor(view.height * 0.88));
    }
    await options.check();
    return { images, coverage };
  } finally {
    try {
      await options.check();
      await scroll(origin.top);
    } catch {
      /* page closed or navigated */
    }
  }
}
