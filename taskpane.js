/*
 * UH Reference Checker — task pane logic.
 *
 * Pipeline:
 *   1. Read paragraphs from the Word document (selection or whole-doc scan).
 *   2. For each paragraph: read its HTML so italics/hyperlinks survive, walk
 *      it through the engine to get italicRanges/linkRanges, then run the
 *      validator and auto-fixer over the plain text.
 *   3. Render side-by-side cards in the task pane.
 *   4. On "Apply", insert the auto-fixed HTML back into the same paragraph
 *      and apply a hanging indent (per HSK §2.1).
 *
 * All engine logic (autoFix, checkReference, renderHighlightedOriginal,
 * renderFixedHTML, extractTextAndItalics, getItalicHints, …) is loaded
 * from engine.js — the same code as the standalone HTML tool.
 */

// State across the session
let scannedResults = []; // [{ uid, originalText, italicRanges, linkRanges, autoFixed, issues, type, isApplied }]

// ─── Init ─────────────────────────────────────────────────────────────────
Office.onReady((info) => {
  if (info.host !== Office.HostType.Word) {
    showError('This add-in must be used inside Microsoft Word.');
    return;
  }
  document.getElementById('btn-check-selection').addEventListener('click', () => checkRefs('selection'));
  document.getElementById('btn-check-document').addEventListener('click', () => checkRefs('document'));
  document.getElementById('btn-apply-all').addEventListener('click', applyAllFixes);
  document.getElementById('btn-rescan').addEventListener('click', () => showStep('idle'));
  document.getElementById('btn-error-back').addEventListener('click', () => showStep('idle'));
  document.getElementById('footer-info').addEventListener('click', (e) => {
    e.preventDefault();
    showAbout();
  });
});

// ─── Step navigation ──────────────────────────────────────────────────────
function showStep(name) {
  for (const s of ['idle', 'scanning', 'results', 'error']) {
    document.getElementById('step-' + s).classList.toggle('hidden', s !== name);
  }
}

function setScanningText(t) {
  const el = document.getElementById('scanning-text');
  if (el) el.textContent = t;
}

function showError(msg) {
  document.getElementById('error-text').textContent = msg;
  showStep('error');
}

function showAbout() {
  alert(
    'UH Reference Checker — v1.0\n\n' +
    'Validates and auto-fixes academic references against the\n' +
    'University of Hertfordshire School of Health and Social Work\n' +
    'Referencing Guidelines 2020–21 (APA 7th).\n\n' +
    'The fix engine handles: HTML entities, "and" → "&", Oxford commas,\n' +
    'Harvard year wrapping, missing periods, edition format, place of\n' +
    'publication, "pp." in journal pages, DOI URL normalisation, and more.'
  );
}

// ─── Read paragraphs from Word ───────────────────────────────────────────
async function checkRefs(scope) {
  showStep('scanning');
  setScanningText(scope === 'selection'
    ? 'Reading selected paragraphs…'
    : 'Scanning whole document for references…');

  try {
    scannedResults = [];

    await Word.run(async (context) => {
      // Collect candidate paragraphs
      let candidates;
      if (scope === 'selection') {
        candidates = context.document.getSelection().paragraphs;
      } else {
        candidates = context.document.body.paragraphs;
      }
      candidates.load(['text', 'style', 'styleBuiltIn']);
      await context.sync();

      let items = candidates.items;

      if (scope === 'document') {
        items = filterToReferenceSection(items);
      }

      // Keep only non-empty
      items = items.filter(p => p.text && p.text.trim().length > 0);

      if (items.length === 0) {
        return; // handled below
      }

      setScanningText(`Reading formatting for ${items.length} paragraph${items.length === 1 ? '' : 's'}…`);

      // Load uniqueLocalId for stable re-location later, and get HTML so we
      // see italics. We collect ClientResults during this loop and read
      // their .value AFTER context.sync().
      const htmlResults = [];
      for (const para of items) {
        para.load(['uniqueLocalId']);
        htmlResults.push(para.getHtml());
      }
      await context.sync();

      // Process each paragraph into a scannedResult entry
      for (let i = 0; i < items.length; i++) {
        const para = items[i];
        const html = htmlResults[i].value || '';
        const parsed = parseParagraphHTML(html);
        const text = stripParagraphPrefix(parsed.text);
        if (!text) continue;

        const checked = checkReference(text);
        const autoFixed = autoFix(text);

        scannedResults.push({
          uid: para.uniqueLocalId,
          originalText: text,
          italicRanges: shiftRanges(parsed.italicRanges, parsed.text, text),
          linkRanges: shiftRanges(parsed.linkRanges, parsed.text, text, true),
          autoFixed,
          issues: checked.issues,
          type: checked.type,
          isApplied: false,
        });
      }
    });

    if (scannedResults.length === 0) {
      showError(
        scope === 'selection'
          ? 'No paragraphs are selected, or the selection is empty. Highlight your reference list first.'
          : 'No reference paragraphs were found. Either highlight the list and use "Check selected paragraphs", or add a "References" heading above your list.'
      );
      return;
    }

    renderResults();
    showStep('results');
  } catch (e) {
    console.error(e);
    showError('Could not scan the document: ' + (e.message || e));
  }
}

// If we scanned the whole document, narrow the items to the actual reference
// section: from a "References" / "Bibliography" heading until the next
// heading-styled paragraph. Falls back to the last ~50 paragraphs if no
// heading is found.
function filterToReferenceSection(items) {
  const refHeadingRe = /^(references|bibliography|reference list|works cited)\s*$/i;
  const isHeading = (p) => {
    const style = ((p.style || '') + ' ' + (p.styleBuiltIn || '')).toString();
    return /heading|^title$/i.test(style);
  };

  let startIdx = -1;
  for (let i = 0; i < items.length; i++) {
    const p = items[i];
    if (!p.text) continue;
    if (!refHeadingRe.test(p.text.trim())) continue;
    if (isHeading(p)) { startIdx = i + 1; break; }
  }

  if (startIdx < 0) {
    // No clear heading — assume references are toward the end of the doc
    return items.slice(Math.max(0, items.length - 50));
  }

  let endIdx = items.length;
  for (let j = startIdx; j < items.length; j++) {
    if (isHeading(items[j])) { endIdx = j; break; }
  }
  return items.slice(startIdx, endIdx);
}

// Parse the HTML Word gives us for a paragraph. extractTextAndItalics is the
// same DOM walker the standalone tool uses for the contenteditable input,
// so journal-name italics, hyperlinks, and Word's <span style="font-style:
// italic"> spans are all handled identically.
function parseParagraphHTML(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return extractTextAndItalics(div);
}

// stripParagraphPrefix mirrors the leading-numbering strip in splitReferences
// so a paragraph that starts "1. Smith, J. (2020)…" becomes "Smith, J.…".
function stripParagraphPrefix(text) {
  return (text || '')
    .replace(/^(?:\s*\[?\d+\]?[.)]\s+|[\s•‣◦⁃⁌⁍-]+)/, '')
    .trim();
}

// shiftRanges translates italic/link ranges from the original parsed text
// coordinates to the trimmed-and-prefix-stripped text coordinates that the
// engine uses for validator/fixer output. The amount we trimmed off the front
// is the difference in lengths once we account for whitespace/numbering.
function shiftRanges(ranges, originalText, strippedText, keepThird) {
  if (!ranges || !ranges.length) return [];
  const offset = (originalText || '').indexOf(strippedText);
  if (offset <= 0) return ranges.slice();
  const out = [];
  for (const r of ranges) {
    const s = r[0] - offset;
    const e = r[1] - offset;
    if (e <= 0 || s >= strippedText.length) continue;
    const ns = Math.max(0, s);
    const ne = Math.min(strippedText.length, e);
    if (ns < ne) {
      out.push(keepThird ? [ns, ne, r[2]] : [ns, ne]);
    }
  }
  return out;
}

// ─── Rendering ────────────────────────────────────────────────────────────
function renderResults() {
  const container = document.getElementById('results-list');
  const summary = document.getElementById('results-summary');
  const applyAllBtn = document.getElementById('btn-apply-all');

  let okCount = 0, warnCount = 0, errCount = 0, fixableCount = 0;
  for (const r of scannedResults) {
    const sev = severity(r);
    if (sev === 'err') errCount++;
    else if (sev === 'warn') warnCount++;
    else okCount++;
    if (r.autoFixed.applied.length > 0 && !r.isApplied) fixableCount++;
  }

  summary.innerHTML = `
    <div>
      <span class="stat ok"><span class="stat-num">${okCount}</span> OK</span>
      <span class="stat warn"><span class="stat-num">${warnCount}</span> warning</span>
      <span class="stat err"><span class="stat-num">${errCount}</span> error</span>
    </div>
    <div style="color:var(--text-muted); font-size: 11.5px; margin-top: 4px;">
      ${scannedResults.length} reference${scannedResults.length === 1 ? '' : 's'} checked
      ${fixableCount > 0 ? ` · ${fixableCount} auto-fixable` : ''}
    </div>
  `;
  applyAllBtn.disabled = fixableCount === 0;
  applyAllBtn.textContent = fixableCount > 0
    ? `Apply all fixes (${fixableCount})`
    : 'Apply all fixes';

  container.innerHTML = '';
  scannedResults.forEach((r, i) => container.appendChild(renderCard(r, i)));
}

function severity(r) {
  if (r.issues.some(x => x.severity === 'error')) return 'err';
  if (r.issues.some(x => x.severity === 'warning')) return 'warn';
  return 'ok';
}

function renderCard(r, idx) {
  const card = document.createElement('div');
  const sev = severity(r);
  const isFixable = r.autoFixed.applied.length > 0;
  card.className = 'ref-card ' + (r.isApplied ? 'applied' : sev === 'err' ? 'error' : sev === 'warn' ? 'warning' : '');

  const errs = r.issues.filter(x => x.severity === 'error').length;
  const warns = r.issues.filter(x => x.severity === 'warning').length;

  const badgeClass = r.isApplied ? 'badge-ok' : sev === 'err' ? 'badge-err' : sev === 'warn' ? 'badge-warn' : 'badge-ok';
  const badgeText = r.isApplied
    ? '✓ Applied'
    : sev === 'err' ? `${errs} error${errs !== 1 ? 's' : ''}`
    : sev === 'warn' ? `${warns} warning${warns !== 1 ? 's' : ''}`
    : '✓ OK';

  const originalHTML = renderHighlightedOriginal(
    r.originalText, r.autoFixed.errorRanges, r.italicRanges, r.linkRanges
  );
  const hints = getItalicHints({ raw: r.originalText, italicRanges: r.italicRanges });
  const fixedHTML = renderFixedHTML(r.autoFixed.fixed, hints);
  const unchanged = r.autoFixed.fixed.trim() === r.originalText.trim()
                 && r.autoFixed.applied.length === 0;

  const fixesAppliedHTML = r.autoFixed.applied.length
    ? `<div class="fixes-applied">${r.autoFixed.applied.map(f => `<div class="fix-line">${escapeHtml(f)}</div>`).join('')}</div>`
    : (unchanged ? `<div class="no-changes">No auto-fixes needed.</div>` : '');

  const issuesHTML = r.issues.length === 0
    ? `<div class="issue-item info"><span class="issue-icon">i</span><span>No automated issues found.</span></div>`
    : r.issues.map(i => `
        <div class="issue-item ${i.severity}">
          <span class="issue-icon">${i.severity === 'error' ? '✕' : i.severity === 'warning' ? '!' : 'i'}</span>
          <span>
            ${escapeHtml(i.message)}
            ${i.ruleRef ? `<div class="issue-rule">${escapeHtml(i.ruleRef)}</div>` : ''}
            ${i.suggestion ? `<div class="issue-suggestion">→ ${escapeHtml(i.suggestion)}</div>` : ''}
          </span>
        </div>
      `).join('');

  card.innerHTML = `
    <div class="ref-card-head">
      <div class="ref-card-badges">
        <span class="badge ${badgeClass}">${badgeText}</span>
        <span class="badge-type">${r.type}</span>
        <span class="badge-ref-num">#${idx + 1}</span>
      </div>
    </div>
    <div class="section-label">Original</div>
    <div class="ref-original">${originalHTML}</div>
    ${r.isApplied || !isFixable ? '' : `
      <div class="section-label">Auto-fixed (preview)</div>
      <div class="ref-fixed">${fixedHTML}</div>
    `}
    ${fixesAppliedHTML}
    <div class="section-label">Issues</div>
    <div class="issues-list">${issuesHTML}</div>
    <div class="ref-card-actions">
      ${r.isApplied
        ? '<span style="font-size:12px;color:var(--success);font-weight:600;">✓ Applied to document</span>'
        : isFixable
          ? `<button class="btn btn-success btn-small" data-act="apply" data-idx="${idx}">Apply fix in document</button>
             <button class="btn btn-secondary btn-small" data-act="ignore" data-idx="${idx}">Ignore</button>`
          : `<button class="btn btn-secondary btn-small" data-act="ignore" data-idx="${idx}">Dismiss</button>`
      }
    </div>
  `;

  card.querySelectorAll('button[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.idx, 10);
      if (btn.dataset.act === 'apply') applyFix(i);
      else if (btn.dataset.act === 'ignore') dismissCard(i);
    });
  });

  return card;
}

function escapeHtml(s) {
  if (s === undefined || s === null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Apply a single fix to the document ──────────────────────────────────
async function applyFix(idx) {
  const r = scannedResults[idx];
  if (!r || r.isApplied) return;

  const hints = getItalicHints({ raw: r.originalText, italicRanges: r.italicRanges });
  const fixedHtmlContent = renderFixedHTML(r.autoFixed.fixed, hints);

  try {
    await Word.run(async (context) => {
      // Re-locate the paragraph by uniqueLocalId (survives across Word.run
      // calls). We have to scan body.paragraphs and compare ids.
      const paragraphs = context.document.body.paragraphs;
      paragraphs.load(['uniqueLocalId']);
      await context.sync();

      let target = null;
      for (const p of paragraphs.items) {
        if (p.uniqueLocalId === r.uid) { target = p; break; }
      }
      if (!target) {
        // Fallback: match by text (in case ids weren't stable)
        paragraphs.load(['text']);
        await context.sync();
        target = paragraphs.items.find(p => p.text && p.text.trim() === r.originalText);
      }
      if (!target) {
        throw new Error('Could not re-locate the paragraph — it may have been edited or removed.');
      }

      // Replace the paragraph's contents with the fixed HTML.
      // insertHtml('Replace') keeps paragraph-level formatting (style,
      // alignment) and replaces text+inline-formatting only.
      target.insertHtml(fixedHtmlContent, Word.InsertLocation.replace);

      // Apply hanging indent per HSK §2.1 (36 points = 0.5 inch — the
      // standard UH HSK measurement).
      target.firstLineIndent = -36;
      target.leftIndent = 36;

      await context.sync();
    });

    r.isApplied = true;
    renderResults();
  } catch (e) {
    console.error(e);
    alert('Could not apply fix: ' + (e.message || e));
  }
}

// ─── Apply every auto-fixable change in one pass ─────────────────────────
async function applyAllFixes() {
  const btn = document.getElementById('btn-apply-all');
  btn.disabled = true;
  const toApply = scannedResults.filter(r => !r.isApplied && r.autoFixed.applied.length > 0);
  if (toApply.length === 0) { btn.disabled = false; return; }

  btn.textContent = `Applying 0 / ${toApply.length}…`;
  try {
    await Word.run(async (context) => {
      const paragraphs = context.document.body.paragraphs;
      paragraphs.load(['uniqueLocalId', 'text']);
      await context.sync();

      const byId = new Map();
      const byText = new Map();
      for (const p of paragraphs.items) {
        byId.set(p.uniqueLocalId, p);
        const txt = (p.text || '').trim();
        if (txt) byText.set(txt, p);
      }

      let done = 0;
      for (const r of toApply) {
        let target = byId.get(r.uid);
        if (!target) target = byText.get(r.originalText);
        if (!target) continue;

        const hints = getItalicHints({ raw: r.originalText, italicRanges: r.italicRanges });
        const fixedHtmlContent = renderFixedHTML(r.autoFixed.fixed, hints);
        target.insertHtml(fixedHtmlContent, Word.InsertLocation.replace);
        target.firstLineIndent = -36;
        target.leftIndent = 36;
        r.isApplied = true;
        done++;
        btn.textContent = `Applying ${done} / ${toApply.length}…`;
      }
      await context.sync();
    });
  } catch (e) {
    console.error(e);
    alert('Could not apply all fixes: ' + (e.message || e));
  } finally {
    renderResults();
  }
}

// ─── Dismiss a card (visual only — does not change the document) ─────────
function dismissCard(idx) {
  scannedResults.splice(idx, 1);
  renderResults();
}
