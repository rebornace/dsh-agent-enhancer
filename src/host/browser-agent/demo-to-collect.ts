/**
 * Convert a saved demonstration flow (navigate + optional next-page/scroll)
 * into a deterministic browser_collect recipe. The live page is probed for
 * repeated item containers + fields without a model call; the resulting recipe
 * runs through browser_collect with zero model steps per page.
 *
 * Flows with form fills, filters, or arbitrary clicks cannot be represented by
 * browser_collect; those are rejected with the exact step that is not
 * expressible so the user can keep replaying the flow or ask the agent to
 * refine selectors once.
 */

import type { CollectField, CollectRecipeConfig, CollectRequest, CollectResult } from './collect.ts'
import type { CollectRecipeMeta, CollectRecipeStore } from './collect-recipes.ts'
import { samePage } from './demo-replay.ts'
import type { DemoStep } from './demo.ts'

export interface DemoToCollectPlan {
  readonly url?: string
  readonly nextSelector?: string
  readonly scroll?: boolean
}

export type DemoToCollectPlanResult =
  | { readonly ok: true; readonly plan: DemoToCollectPlan; readonly notes: readonly string[] }
  | { readonly ok: false; readonly error: string }

export interface CollectDetection {
  readonly url: string
  readonly title: string
  readonly item: string
  readonly count: number
  readonly fields: readonly CollectField[]
}

const NEXT_PAGE_NAME = /下一页|下页|next\s*page|next|加载更多|查看更多|load\s*more|more/i
const SCROLL_KEYS = new Set(['PageDown', 'End'])

function stepLabel(step: DemoStep): string {
  switch (step.kind) {
    case 'navigate':
      return `打开 ${step.url}`
    case 'click':
      return `点击「${step.name}」`
    case 'fill':
      return `在「${step.name}」填写`
    case 'press':
      return `按 ${step.key}`
    default: {
      const exhaustive: never = step
      return JSON.stringify(exhaustive)
    }
  }
}

/**
 * Translate the recorded interaction skeleton into page-level collect options.
 * Only pure page-open flows plus one pagination mechanism (a next-page click or
 * scroll key) are convertible; everything else is refused with the step named.
 */
export function planDemoToCollect(steps: readonly DemoStep[]): DemoToCollectPlanResult {
  let url: string | undefined
  let nextSelector: string | undefined
  let scroll = false
  const notes: string[] = []
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]!
    if (step.kind === 'navigate') {
      const trimmed = step.url.trim()
      if (!/^https?:\/\//i.test(trimmed)) {
        return { ok: false, error: `第 ${index + 1} 步不是 http(s) 页面：${step.url}` }
      }
      if (url === undefined) {
        url = trimmed
        notes.push(`起点：${trimmed}`)
      } else if (!samePage(url, trimmed)) {
        return {
          ok: false,
          error: `第 ${index + 1} 步跳到了另一个页面（${expectHost(trimmed)}），browser_collect 只能从同一个列表页翻页；请保留为演示流程或让智能体按实际页面写采集配方`,
        }
      }
      continue
    }
    if (step.kind === 'click') {
      const looksNext = NEXT_PAGE_NAME.test(step.name) || NEXT_PAGE_NAME.test(step.selector)
      if (!looksNext) {
        return {
          ok: false,
          error: `第 ${index + 1} 步是${stepLabel(step)}，不是翻页步骤，无法直接变成 browser_collect；请保留为演示流程（重放同样不耗模型逐步点击），或让智能体按实际页面写采集配方`,
        }
      }
      const selector = step.selector.trim()
      if (selector === '') {
        return { ok: false, error: `第 ${index + 1} 步的翻页按钮没有可用的 CSS 选择器` }
      }
      if (nextSelector !== undefined && nextSelector !== selector) {
        return { ok: false, error: `流程里有多个不同的翻页按钮（第 ${index + 1} 步），browser_collect 只支持一个 nextSelector` }
      }
      if (scroll) {
        return { ok: false, error: '流程同时包含滚动和翻页点击，browser_collect 只能选一种分页方式' }
      }
      nextSelector = selector
      notes.push(`翻页：点击「${step.name}」`)
      continue
    }
    if (step.kind === 'press') {
      if (!SCROLL_KEYS.has(step.key)) {
        return { ok: false, error: `第 ${index + 1} 步是${stepLabel(step)}，browser_collect 不支持这个按键；请保留为演示流程` }
      }
      if (nextSelector !== undefined) {
        return { ok: false, error: '流程同时包含滚动和翻页点击，browser_collect 只能选一种分页方式' }
      }
      scroll = true
      notes.push('翻页：滚动加载')
      continue
    }
    return {
      ok: false,
      error: `第 ${index + 1} 步是${stepLabel(step)}（表单 / 筛选等操作），browser_collect 不支持在采集前逐项操作；请保留为演示流程，或让智能体先完成筛选后直接写 browser_collect 采集配方`,
    }
  }
  if (nextSelector !== undefined && scroll) {
    return { ok: false, error: '流程同时包含滚动和翻页点击，browser_collect 只能选一种分页方式' }
  }
  return {
    ok: true,
    plan: {
      ...(url === undefined ? {} : { url }),
      ...(nextSelector === undefined ? {} : { nextSelector }),
      ...(scroll ? { scroll: true } : {}),
    },
    notes,
  }
}

function expectHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/**
 * Runs inside the page (plain JS, serialized by Playwright). Finds repeated
 * item containers and a small set of consistent fields without a model call.
 */
export const COLLECT_DETECT_FUNCTION = String.raw`function () {
  var clean = function (value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  };
  var doc = document;
  var NOISE_TAG = /^(script|style|noscript|template|svg|option|select|br|hr|meta|link|head|html|body)$/;
  var NOISE_ROLE = /^(navigation|banner|contentinfo|menu|menubar|tablist|toolbar|search|dialog)$/;
  var NOISE_TEXT = /filter|(?:^|[^a-z])tabs?(?:[^a-z]|$)|menu|nav|breadcrumb|pagination|pager|cookie|banner|footer|header|aside|advert|toolbar|sidebar|share|comment|language|locale|currency|country|region|seo/i;
  var POSITIVE_TEXT = /card|item|product|result|list|row|post|article|entry|goods|offer|house|hotel|job|record|media|cell/i;

  var classTokens = function (el) {
    var raw = typeof el.className === 'string'
      ? el.className
      : (el.getAttribute ? el.getAttribute('class') || '' : '');
    return raw.split(/\s+/).filter(function (token) {
      return token !== '' && /^[A-Za-z_-][A-Za-z0-9_-]*$/.test(token) && !/\d{5,}/.test(token);
    });
  };
  var isNoise = function (el) {
    var tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (NOISE_TAG.test(tag)) return true;
    var role = el.getAttribute ? (el.getAttribute('role') || '').toLowerCase() : '';
    if (NOISE_ROLE.test(role)) return true;
    if (el.hidden === true) return true;
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return true;
    var ancestor = el.parentElement;
    var depth = 0;
    while (ancestor && ancestor !== doc.body && depth < 4) {
      var atag = ancestor.tagName ? ancestor.tagName.toLowerCase() : '';
      if (atag === 'nav' || atag === 'header' || atag === 'footer' || atag === 'aside' || atag === 'menu') return true;
      var arole = ancestor.getAttribute ? (ancestor.getAttribute('role') || '').toLowerCase() : '';
      if (NOISE_ROLE.test(arole)) return true;
      ancestor = ancestor.parentElement;
      depth += 1;
    }
    return false;
  };

  var candidates = [];
  var all = doc.querySelectorAll('body *');
  for (var i = 0; i < all.length; i++) {
    var parent = all[i];
    if (isNoise(parent)) continue;
    var rawKids = [];
    for (var j = 0; j < parent.children.length; j++) {
      var child = parent.children[j];
      if (isNoise(child)) continue;
      var text = clean(child.textContent);
      rawKids.push({ el: child, text: text, tag: child.tagName, classes: classTokens(child) });
    }
    if (rawKids.length < 3 || rawKids.length > 160) continue;
    var clusters = {};
    var order = [];
    for (var k = 0; k < rawKids.length; k++) {
      var kid = rawKids[k];
      var sig = kid.tag + '|' + kid.classes.slice().sort().join('.');
      if (!clusters[sig]) { clusters[sig] = []; order.push(sig); }
      clusters[sig].push(kid);
    }
    for (var oi = 0; oi < order.length; oi++) {
      var list = clusters[order[oi]];
      if (list.length < 3) continue;
      var totalLen = 0;
      var links = 0;
      for (var m = 0; m < list.length; m++) {
        totalLen += list[m].text.length;
        if (list[m].el.querySelector && list[m].el.querySelector('a[href]')) links += 1;
      }
      var avgLen = totalLen / list.length;
      var cls = (list[0].classes.join(' ') + ' ' + (typeof parent.className === 'string' ? parent.className : '')).toLowerCase();
      var hint = 0;
      if (POSITIVE_TEXT.test(cls)) hint += 22;
      if (NOISE_TEXT.test(cls)) hint -= 35;
      var tag = list[0].tag.toLowerCase();
      var tagPenalty = (tag === 'a' || tag === 'button' || tag === 'span' || tag === 'i' || tag === 'em' || tag === 'strong') ? -14 : 0;
      var score = Math.min(list.length, 60) * 1.5
        + Math.min(avgLen, 220) * 0.3
        + (links / list.length) * 28
        + hint + tagPenalty
        + (parent === doc.body ? -18 : 0);
      if (avgLen < 6) score -= 24;
      if (list.length > 90) score -= (list.length - 90) * 0.4;
      if (score < 26) continue;
      candidates.push({ parent: parent, kids: list, score: score });
    }
  }
  candidates.sort(function (a, b) { return b.score - a.score; });

  var validSelector = function (selector, kids) {
    var found;
    try { found = Array.prototype.slice.call(doc.querySelectorAll(selector)); } catch (error) { return false; }
    if (found.length !== kids.length) return false;
    for (var n = 0; n < kids.length; n++) {
      if (found.indexOf(kids[n].el) === -1) return false;
    }
    return true;
  };

  var selectorFor = function (parent, kids) {
    var tag = kids[0].tag.toLowerCase();
    var shared = kids[0].classes.filter(function (token) {
      for (var n = 1; n < kids.length; n++) if (kids[n].classes.indexOf(token) === -1) return false;
      return true;
    });
    var options = [];
    var n2;
    for (n2 = 0; n2 < shared.length; n2++) options.push(tag + '.' + shared[n2]);
    for (n2 = 0; n2 < shared.length; n2++) {
      for (var n3 = n2 + 1; n3 < shared.length; n3++) {
        options.push(tag + '.' + shared[n2] + '.' + shared[n3]);
      }
    }
    var parentTag = parent.tagName.toLowerCase();
    var parentClasses = classTokens(parent);
    for (n2 = 0; n2 < parentClasses.length; n2++) {
      for (var s = 0; s < shared.length; s++) {
        options.push(parentTag + '.' + parentClasses[n2] + ' > ' + tag + '.' + shared[s]);
      }
      options.push(parentTag + '.' + parentClasses[n2] + ' > ' + tag);
    }
    ['data-testid', 'data-test', 'role', 'itemprop'].forEach(function (attr) {
      var val = kids[0].el.getAttribute ? kids[0].el.getAttribute(attr) : null;
      if (val) options.push(tag + '[' + attr + '="' + String(val).replace(/"/g, '\\"') + '"]');
    });
    options.push(tag);
    for (var x = 0; x < options.length; x++) {
      if (validSelector(options[x], kids)) return options[x];
    }
    return '';
  };

  var relSelector = function (itemEl, el) {
    if (el === itemEl) return '';
    var tag = el.tagName.toLowerCase();
    var classes = classTokens(el);
    var path = [];
    var cursor = el;
    while (cursor && cursor !== itemEl) {
      var ctag = cursor.tagName.toLowerCase();
      var cclasses = classTokens(cursor);
      if (cclasses.length > 0) {
        path.unshift(ctag + '.' + cclasses[0]);
        break;
      }
      var parent = cursor.parentElement;
      if (!parent) break;
      var sameTag = 0;
      var indexOf = 0;
      for (var i = 0; i < parent.children.length; i++) {
        if (parent.children[i].tagName === cursor.tagName) {
          sameTag += 1;
          if (parent.children[i] === cursor) indexOf = sameTag;
        }
      }
      path.unshift(ctag + ':nth-of-type(' + indexOf + ')');
      cursor = parent;
    }
    return path.join(' > ');
  };

  var pickField = function (kids, predicate, maxText) {
    var first = kids[0].el;
    var nodes = first.querySelectorAll('*');
    var best = null;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var text = clean(node.textContent);
      if (text.length === 0 || text.length > maxText) continue;
      if (!predicate(node, text)) continue;
      var sel = relSelector(first, node);
      if (sel === '') continue;
      var hits = 0;
      for (var k = 0; k < kids.length; k++) {
        var found;
        try { found = kids[k].el.querySelector(sel); } catch (error) { found = null; }
        if (found && clean(found.textContent) !== '') hits += 1;
      }
      if (hits < Math.max(2, Math.ceil(kids.length * 0.6))) continue;
      best = { selector: sel, length: text.length };
      break;
    }
    return best ? best.selector : '';
  };

  var pickGroup = null;
  var itemSelector = '';
  for (var c = 0; c < candidates.length && !itemSelector; c++) {
    var chosen = selectorFor(candidates[c].parent, candidates[c].kids);
    if (chosen !== '') { pickGroup = candidates[c]; itemSelector = chosen; }
  }
  if (!pickGroup) {
    return { url: location.href, title: doc.title || '', item: '', count: 0, fields: [], error: '页面上没有识别到重复的列表条目' };
  }
  var kids = pickGroup.kids;
  var fields = [];
  var first = kids[0].el;
  var titleSelector = '';
  var headings = first.querySelector('h1, h2, h3, h4, h5, [role="heading"]');
  if (headings && clean(headings.textContent) !== '') {
    var headingHits = 0;
    for (var h = 0; h < kids.length; h++) {
      var heading = kids[h].el.querySelector('h1, h2, h3, h4, h5, [role="heading"]');
      if (heading && clean(heading.textContent) !== '') headingHits += 1;
    }
    if (headingHits >= Math.max(2, Math.ceil(kids.length * 0.6))) titleSelector = 'h1, h2, h3, h4, h5, [role="heading"]';
  }
  var linkHits = 0;
  var linkTextHits = 0;
  for (var l = 0; l < kids.length; l++) {
    var link = kids[l].el.querySelector('a[href]');
    if (link) {
      linkHits += 1;
      if (clean(link.textContent) !== '' || (link.getAttribute('aria-label') || '') !== '') linkTextHits += 1;
    }
  }
  if (titleSelector !== '') {
    fields.push({ name: 'title', selector: titleSelector });
  } else if (linkHits >= Math.max(2, Math.ceil(kids.length * 0.6)) && linkTextHits >= Math.max(2, Math.ceil(kids.length * 0.6))) {
    fields.push({ name: 'title', selector: 'a[href]' });
  }
  if (linkHits >= Math.max(2, Math.ceil(kids.length * 0.6))) {
    fields.push({ name: 'url', selector: 'a[href]', attr: 'href', absoluteUrl: true });
  }
  var priceSelector = pickField(kids, function (node, text) {
    return /([¥￥$€£]\s*\d)|(\d[\d,]*(\.\d+)?\s*(元|起|万))/.test(text) || /price|amount|cost/i.test(node.className || '');
  }, 48);
  if (priceSelector !== '') fields.push({ name: 'price', selector: priceSelector });
  var scoreSelector = pickField(kids, function (node, text) {
    var cls = typeof node.className === 'string' ? node.className : '';
    if (/score|rating|star|level|grade|diamond|钻/i.test(cls) && /\d/.test(text)) return true;
    return /^\d(\.\d+)?\s*(分|\/5|星|钻)?$/.test(text);
  }, 32);
  if (scoreSelector !== '' && scoreSelector !== priceSelector) fields.push({ name: 'score', selector: scoreSelector });
  var imageHits = 0;
  for (var im = 0; im < kids.length; im++) {
    var img = kids[im].el.querySelector('img[src], img[data-src]');
    if (img) imageHits += 1;
  }
  if (imageHits >= Math.max(2, Math.ceil(kids.length * 0.6))) {
    fields.push({ name: 'image', selector: 'img[src]', attr: 'src', absoluteUrl: true });
  }
  fields.push({ name: 'text' });
  // De-duplicate by name while preserving order.
  var seenNames = {};
  fields = fields.filter(function (field) {
    if (seenNames[field.name]) return false;
    seenNames[field.name] = true;
    return true;
  });
  return {
    url: location.href,
    title: doc.title || '',
    item: itemSelector,
    count: kids.length,
    fields: fields,
  };
}`;

export interface ConvertCollectDriver {
  detectCollect?(input?: { readonly url?: string; readonly signal?: AbortSignal }): Promise<CollectDetection>
  collect?(input: CollectRequest): Promise<CollectResult>
}

export interface ConvertDemoToCollectOptions {
  readonly name: string
  readonly steps: readonly DemoStep[]
  readonly driver: ConvertCollectDriver
  readonly store: CollectRecipeStore
  readonly signal?: AbortSignal
  readonly now?: number
  readonly preview?: boolean
  readonly onDetected?: (detection: CollectDetection) => void
}

export type ConvertDemoToCollectResult =
  | {
    readonly ok: true
    readonly recipe: CollectRecipeMeta
    readonly config: CollectRecipeConfig
    readonly notes: readonly string[]
    readonly previewRows?: number
    readonly previewColumns?: readonly string[]
  }
  | { readonly ok: false; readonly error: string }

/** Plan → live DOM probe → optional one-page collect preview → save recipe. */
export async function convertDemoToCollect(
  input: ConvertDemoToCollectOptions,
): Promise<ConvertDemoToCollectResult> {
  const planned = planDemoToCollect(input.steps)
  if (!planned.ok) return planned
  if (typeof input.driver.detectCollect !== 'function') {
    return { ok: false, error: '当前浏览器驱动不支持识别页面列表结构' }
  }
  let detection: CollectDetection
  try {
    detection = await input.driver.detectCollect({
      ...(planned.plan.url === undefined ? {} : { url: planned.plan.url }),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    })
  } catch (error) {
    return { ok: false, error: `识别页面结构失败：${error instanceof Error ? error.message : String(error)}` }
  }
  if (detection.item.trim() === '' || detection.fields.length === 0) {
    return { ok: false, error: '页面上没有识别到可采集的重复条目 / 字段；可以让智能体手动指定选择器后保存采集配方' }
  }
  input.onDetected?.(detection)
  const config: CollectRecipeConfig = {
    ...planned.plan,
    item: detection.item,
    fields: detection.fields,
  }
  let previewRows: number | undefined
  let previewColumns: readonly string[] | undefined
  if (input.preview !== false && typeof input.driver.collect === 'function') {
    try {
      const preview = await input.driver.collect({
        ...planned.plan,
        item: config.item,
        fields: config.fields,
        maxPages: 1,
        maxItems: 5,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      previewRows = preview.rows.length
      previewColumns = preview.columns
    } catch (error) {
      return { ok: false, error: `试采集失败：${error instanceof Error ? error.message : String(error)}` }
    }
    if (previewRows === 0) {
      return { ok: false, error: '识别到的选择器试采集没有结果，未保存配方；可以让智能体检查页面后重试' }
    }
  }
  const savedName = input.name.trim().slice(0, 60)
  if (savedName === '') return { ok: false, error: '流程名不能为空' }
  const saved = input.store.save({
    name: savedName,
    config,
    ...(input.now === undefined ? {} : { now: input.now }),
  })
  if (!saved.ok) return { ok: false, error: saved.error }
  if (previewRows !== undefined) {
    input.store.recordRun(saved.recipe.id, {
      status: previewRows > 0 ? 'ok' : 'stopped',
      rows: previewRows,
      pages: 1,
      reason: 'converted-preview',
    })
  }
  return {
    ok: true,
    recipe: saved.recipe,
    config,
    notes: planned.notes,
    ...(previewRows === undefined ? {} : { previewRows }),
    ...(previewColumns === undefined ? {} : { previewColumns }),
  }
}
