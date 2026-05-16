// uh-reference-checker engine - extracted from the standalone HTML tool.
// Reusable in both the browser (window-scoped functions, since these are
// declared at script top-level) and Node.js (CommonJS export at the bottom).
// Keep this file in sync with uh-reference-formatter.html if you edit one.

const ACRONYMS = new Set([
  'NHS','NICE','UK','USA','US','UN','WHO','HIV','AIDS','COVID','MRSA','DNA','RNA','HCPC',
  'NMC','NIHR','GMC','BMJ','MRI','CT','EU','EEG','MD','GP','MND','ALS','PTSD','APA','BSI',
  'OSCOLA','CSP','RCN','IHV','HSC','MDA','MHRA','SI','TB','CPR','ADHD','OCD','MS','ICU',
  'CDC','FDA','NIH','PCR','ECG','BP','BMI','IBS','IBD','UTI','STI','STD','HPV','TED','PMC',
  'CINAHL','ISBN','DOI','URL','PDF','HTML','BBC','ITV','NPR','HC','HL','TSO','HMSO','CG'
]);

const KNOWN_PLACES_RE = '(?:London|Oxford|Cambridge|Edinburgh|Manchester|Glasgow|Liverpool|Birmingham|Bristol|Sheffield|Leeds|Belfast|Cardiff|Dublin|New\\s+York|Paris|Berlin|Geneva|Boston|Chicago|San\\s+Francisco|Los\\s+Angeles|Washington(?:,\\s*DC)?|Sydney|Melbourne|Toronto|Singapore|Hong\\s+Kong|Tokyo|Hertfordshire|Hatfield|Switzerland|Basingstoke|Houndmills|Thousand\\s+Oaks|Mahwah|Hoboken|Malden|Chichester|Harlow)';

function escHTML(s) {
  if (s === undefined || s === null) return '';
  const d = document.createElement('div');
  d.textContent = String(s);
  return d.innerHTML;
}

function toSentenceCase(t) {
  if (!t) return '';
  t = String(t).trim();
  // Detect "shouty" input where most words are all-caps (e.g. an UPPERCASE title
  // from a database). In that case don't treat any all-caps word as an acronym.
  // Treat hyphenated compounds ("Meta-analysis") as a single word so that the
  // "analysis" half doesn't trip the "already sentence case" heuristic.
  const wordList = t.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
  let allCapsCount = 0;
  for (const w of wordList) {
    if (w.length > 1 && w === w.toUpperCase()) allCapsCount++;
  }
  const isShouty = wordList.length >= 2 && allCapsCount / wordList.length >= 0.5;

  // If the input is already in sentence case (some non-minor non-first word is
  // lowercase) AND has no problematic long all-caps words AND the first word
  // is already capitalised, preserve it — this keeps proper nouns like
  // "Shoreham" untouched while still normalising titles such as "Effects of
  // TREATMENT on patients" (where TREATMENT is wrong) or "the role of nice
  // guidelines" (where the first letter is lowercase and "nice" should be
  // recognised as the NICE acronym).
  if (!isShouty && wordList.length >= 2) {
    const minorSet = new Set(['a','an','the','and','or','but','of','for','in','on','at','to','by','from','with','as','into','onto','than','via','nor','yet','so']);
    let hasLowerNonMinor = false;
    let hasBadAllCaps = false;
    for (let i = 1; i < wordList.length; i++) {
      const w = wordList[i];
      const lw = w.toLowerCase();
      if (minorSet.has(lw)) continue;
      if (w === lw && /[a-z]/.test(w)) hasLowerNonMinor = true;
      // A long unknown all-caps content word signals the title isn't clean
      const upper = w.toUpperCase();
      if (w === upper && /[A-Z]/.test(w) && w.length > 5 && !ACRONYMS.has(upper)) {
        hasBadAllCaps = true;
      }
    }
    const firstWord = wordList[0];
    const firstIsCap = firstWord && firstWord[0] === firstWord[0].toUpperCase();
    if (hasLowerNonMinor && !hasBadAllCaps && firstIsCap) return t;
  }

  let result = '';
  let nextShouldBeCapital = true;
  const tokens = t.match(/(\w+(?:[-'’]\w+)*|[^\w]+)/g) || [];
  for (const tok of tokens) {
    if (/^\w/.test(tok)) {
      const upperTok = tok.toUpperCase();
      const isKnownAcronym = ACRONYMS.has(upperTok);
      // Only preserve as a non-known acronym if it's all-caps, short (2-5 chars),
      // AND we're not in a shouty title.
      const isShortAllCaps = !isShouty && tok === upperTok && /[A-Z]/.test(tok)
        && tok.length >= 2 && tok.length <= 5;
      let word;
      if (isKnownAcronym) word = upperTok;
      else if (isShortAllCaps) word = tok;
      else word = tok.toLowerCase();
      if (nextShouldBeCapital) {
        word = word.charAt(0).toUpperCase() + word.slice(1);
        nextShouldBeCapital = false;
      }
      result += word;
    } else {
      result += tok;
      if (/[:?!]/.test(tok) && (/[:?!]\s/.test(tok) || /[:?!]$/.test(tok))) {
        nextShouldBeCapital = true;
      }
    }
  }
  return result;
}

// Title case for journal names — capitalises content words, leaves articles/preps/conjs lowercase
// except first and last words

function toTitleCase(s) {
  if (!s) return '';
  s = String(s).trim();
  const minor = new Set(['a','an','the','and','but','or','nor','for','yet','so','as',
                         'in','on','at','to','by','of','up','from','with','into','onto',
                         'over','under','than','via','vs']);
  const words = s.split(/(\s+)/);
  const wordPositions = [];
  for (let i = 0; i < words.length; i++) {
    if (!/^\s+$/.test(words[i])) wordPositions.push(i);
  }
  const lastWordIdx = wordPositions[wordPositions.length - 1];
  for (let i = 0; i < words.length; i++) {
    if (/^\s+$/.test(words[i])) continue;
    const w = words[i];
    if (!w) continue;
    const upperW = w.toUpperCase();
    if (ACRONYMS.has(upperW)) { words[i] = upperW; continue; }
    // All-caps acronyms (2+ chars) preserved
    if (w === upperW && /[A-Z]/.test(w) && w.replace(/[^A-Z]/g,'').length >= 2) continue;
    const isFirst = (i === wordPositions[0]);
    const isLast = (i === lastWordIdx);
    // Words after colon also capitalised
    const prevNonWs = i > 0 ? words.slice(0,i).reverse().find(p => p && !/^\s+$/.test(p)) : '';
    const afterColon = prevNonWs && /[:!?]$/.test(prevNonWs.trim());
    if (isFirst || isLast || afterColon || !minor.has(w.toLowerCase())) {
      words[i] = w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    } else {
      words[i] = w.toLowerCase();
    }
  }
  return words.join('');
}

function formatAuthorName(a) {
  if (!a.family) return '';
  const initials = a.given ? a.given.split(/[\s.-]+/).filter(Boolean).map(n => n[0].toUpperCase()+'.').join(' ') : '';
  // For org authors (no initials), no comma after; for people, "Family, I."
  return initials ? `${a.family}, ${initials}` : a.family;
}

function ensureEndsWithPeriod(s) {
  if (!s) return s;
  return /[.!?]$/.test(s) ? s : s + '.';
}

function formatAuthors(authors) {
  if (!authors || !authors.length) return '';
  let block;
  if (authors.length === 1) block = formatAuthorName(authors[0]);
  else if (authors.length === 2) block = `${formatAuthorName(authors[0])} & ${formatAuthorName(authors[1])}`;
  else if (authors.length <= 20) {
    const rest = authors.slice(0,-1).map(formatAuthorName).join(', ');
    block = `${rest}, & ${formatAuthorName(authors[authors.length-1])}`;
  } else {
    const first19 = authors.slice(0,19).map(formatAuthorName).join(', ');
    block = `${first19}, ...${formatAuthorName(authors[authors.length-1])}`;
  }
  return ensureEndsWithPeriod(block);
}

function ordinalSuffix(n) {
  const num = parseInt(n);
  if (isNaN(num)) return '';
  const s = ['th','st','nd','rd'];
  const v = num % 100;
  return (s[(v-20)%10] || s[v] || s[0]);
}

function endsWithSentenceTerminator(s) {
  return s && /[.!?]\s*$/.test(s);
}

function formatRefHTML(r) {
  const auth = formatAuthors(r.authors);
  const yr = r.year || 'n.d.';
  if (r.type === 'journal') {
    let h = '';
    if (auth) h += `${escHTML(auth)} `;
    const titleClean = toSentenceCase(r.title);
    const titleEnd = endsWithSentenceTerminator(titleClean) ? '' : '.';
    h += `(${escHTML(yr)}). ${escHTML(titleClean)}${titleEnd} `;
    if (r.journal) h += `<i>${escHTML(toTitleCase(r.journal))}</i>`;
    if (r.advanceOnline && !r.volume && !r.pages) {
      h += `. Advance Online Publication.`;
    } else {
      if (r.volume) h += `, <i>${escHTML(r.volume)}</i>`;
      if (r.issue) h += `(${escHTML(r.issue)})`;
      if (r.articleNumber && !r.pages) h += `, Article ${escHTML(r.articleNumber)}`;
      else if (r.pages) h += `, ${escHTML(r.pages)}`;
      h += '.';
    }
    if (r.doi) {
      const doiUrl = r.doi.startsWith('http') ? r.doi : `https://doi.org/${r.doi}`;
      h += ` <a href="${escHTML(doiUrl)}" target="_blank">${escHTML(doiUrl)}</a>`;
    } else if (r.url && !r.url.includes('pubmed.ncbi.nlm.nih.gov') && !r.url.includes('pmc.ncbi.nlm.nih.gov')) {
      // include URL only when no DOI and not a database-only URL (per 2.1 / 2.7)
      h += ` <a href="${escHTML(r.url)}" target="_blank">${escHTML(r.url)}</a>`;
    }
    return h;
  }
  if (r.type === 'book') {
    let h = '';
    if (auth) h += `${escHTML(auth)} `;
    const titleClean = toSentenceCase(r.title);
    h += `(${escHTML(yr)}). <i>${escHTML(titleClean)}</i>`;
    if (r.edition && r.edition !== '1') h += ` (${escHTML(r.edition)}${ordinalSuffix(r.edition)} ed.)`;
    h += '. ';
    if (r.publisher) h += `${escHTML(r.publisher)}.`;
    if (r.doi) {
      const doiUrl = r.doi.startsWith('http') ? r.doi : `https://doi.org/${r.doi}`;
      h += ` <a href="${escHTML(doiUrl)}" target="_blank">${escHTML(doiUrl)}</a>`;
    }
    return h;
  }
  // webpage / other
  let h = '';
  if (auth) h += `${escHTML(auth)} `;
  else if (r.siteName) h += `${escHTML(ensureEndsWithPeriod(r.siteName))} `;
  const titleClean = toSentenceCase(r.title);
  h += `(${escHTML(yr)}). <i>${escHTML(titleClean)}</i>`;
  if (!endsWithSentenceTerminator(titleClean)) h += '.';
  h += ' ';
  // Only include site name if it differs from author
  const authMatchesSite = r.siteName && r.authors?.length &&
    r.siteName.toLowerCase().trim() === (r.authors[0].family || '').toLowerCase().trim();
  if (r.siteName && auth && !authMatchesSite) h += `${escHTML(r.siteName)}. `;
  if (r.url) h += `<a href="${escHTML(r.url)}" target="_blank">${escHTML(r.url)}</a>`;
  return h;
}

function formatRefPlain(r) {
  // Strip HTML tags / unescape from HTML version
  const tmp = document.createElement('div');
  tmp.innerHTML = formatRefHTML(r);
  // Convert <i> to nothing for plain copy (italics carry via HTML clipboard)
  return tmp.textContent || '';
}

function sortRefs(refs) {
  return [...refs].sort((a,b) => {
    const ak = a.authors?.length ? a.authors[0].family.toLowerCase() : (a.siteName||a.title||'').toLowerCase();
    const bk = b.authors?.length ? b.authors[0].family.toLowerCase() : (b.siteName||b.title||'').toLowerCase();
    if (ak < bk) return -1;
    if (ak > bk) return 1;
    return (parseInt(a.year)||9999) - (parseInt(b.year)||9999);
  });
}

function splitReferences(text) {
  if (!text) return [];
  // Normalise line endings, unicode whitespace, curly quotes etc.
  text = text.replace(/\r\n?/g, '\n')
             .replace(/[‘’‚‛]/g, "'")
             .replace(/[“”„‟]/g, '"')
             .replace(/[–—]/g, '-')
             .replace(/ /g, ' ');

  // Try blank-line split first
  let entries = text.split(/\n\s*\n+/).map(s => s.trim()).filter(Boolean);

  // If we only got one entry but there are multiple lines that each look like a ref, split by line
  if (entries.length === 1 && /\n/.test(text)) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    // Heuristic: each line starts with a capital letter and contains "(year)" or "(n.d.)"
    const looksLikeRefs = lines.filter(l => /^[A-ZÀ-ſ]/.test(l) && /\((?:n\.d\.|\d{4})/.test(l)).length;
    if (looksLikeRefs >= lines.length * 0.6 && lines.length >= 2) {
      entries = lines;
    }
  }

  // Strip leading numbering like "1." "1)" "[1]" and bullet chars
  entries = entries.map(e => e.replace(/^(?:\s*\[?\d+\]?[.)]\s+|[\s•‣◦⁃⁌⁍-]+)/, '').trim());

  return entries.filter(Boolean);
}

function extractTextAndItalics(rootNode) {
  let text = '';
  const italicRanges = [];
  const linkRanges = [];

  function walk(node, inItalic, currentHref) {
    if (!node) return;
    if (node.nodeType === 3) { // text node
      let t = node.textContent || '';
      // Normalise the same way splitReferences does so positions stay aligned
      t = t.replace(/\r\n?/g, '\n')
           .replace(/[‘’‚‛]/g, "'")
           .replace(/[“”„‟]/g, '"')
           .replace(/[–—]/g, '-')
           .replace(/ /g, ' ');
      if (t) {
        const start = text.length;
        text += t;
        if (inItalic) italicRanges.push([start, text.length]);
        if (currentHref) linkRanges.push([start, text.length, currentHref]);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    // Skip non-content nodes Word sometimes injects
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'XML' || tag === 'O:P') return;
    // Detect italic from tag or inline style
    const styleItalic = node.style && (node.style.fontStyle === 'italic');
    const tagItalic = tag === 'I' || tag === 'EM' || tag === 'CITE';
    const childItalic = inItalic || tagItalic || styleItalic;
    // Track href on <a> tags so we can preserve hyperlinks
    const href = (tag === 'A' && node.getAttribute('href')) || currentHref;
    // <br> → newline
    if (tag === 'BR') { text += '\n'; return; }
    for (const child of node.childNodes) walk(child, childItalic, href);
    // Treat block-level elements as paragraph terminators (newline after)
    const blockTags = new Set(['P','DIV','LI','UL','OL','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','PRE','TR']);
    if (blockTags.has(tag) && !text.endsWith('\n')) text += '\n';
  }

  walk(rootNode, false, null);
  return { text, italicRanges, linkRanges };
}

// Read the rich-text contenteditable input element and return an array of
// reference items, each with: text, italicRanges, linkRanges. Falls back to
// the plain splitReferences pipeline when the input has no rich formatting.

function extractRefsFromRichInput(el) {
  if (!el) return [];
  // Empty contenteditable
  const rawHTML = el.innerHTML || '';
  if (!rawHTML.trim()) return [];

  // Walk the whole tree once to get a single normalised text string + italic
  // ranges across the entire pasted block.
  const { text: fullText, italicRanges: fullItalic, linkRanges: fullLinks } = extractTextAndItalics(el);

  // Split that text into reference entries (handles blank-line / single-line
  // / numbered-list inputs identically to the previous textarea behaviour).
  const entries = splitReferences(fullText);

  // For each entry, locate it inside fullText and remap italic / link ranges
  // into local coordinates. Use the first non-overlapping occurrence to allow
  // duplicate snippets.
  const results = [];
  let cursor = 0;
  for (const entry of entries) {
    const idx = fullText.indexOf(entry, cursor);
    if (idx < 0) {
      results.push({ text: entry, italicRanges: [], linkRanges: [] });
      continue;
    }
    const start = idx;
    const end = idx + entry.length;
    cursor = end;
    const local = (range) => {
      const s = Math.max(0, range[0] - start);
      const e = Math.min(entry.length, range[1] - start);
      return s < e ? [s, e, range[2]] : null;
    };
    const italicLocal = fullItalic
      .filter(r => r[1] > start && r[0] < end)
      .map(local).filter(Boolean).map(r => [r[0], r[1]]);
    const linkLocal = fullLinks
      .filter(r => r[1] > start && r[0] < end)
      .map(local).filter(Boolean);
    results.push({ text: entry, italicRanges: italicLocal, linkRanges: linkLocal });
  }
  return results;
}

function classifyRef(raw) {
  // Heuristic classification of a reference.
  const txt = raw.toLowerCase();
  // Legal markers
  // Acts of Parliament; Statutory Instruments; legal-publication abbreviations
  if (/\bact\s+\d{4}\b/.test(txt)
      || /\b(c\.\s*\d+|hmso|stationery office|tso|hl bill|hc bill|si\s+\d{4}\/\d+)\b/.test(txt)) {
    return 'legal';
  }
  // Cases: "Name v Name [Year] …" (case-reporting year in square brackets)
  if (/\s+v\.?\s+[\p{L}]/u.test(raw) && /\[(?:19|20)\d{2}\]/.test(raw)) {
    return 'legal';
  }
  // Reported case with abbreviated law report (All ER, WLR, QB, AC, etc.)
  if (/\[(?:19|20)\d{2}\]\s+\d+\s+(?:All\s+ER|WLR|QB|AC|HL|Lloyd's\s+Rep|Ch|Fam|KB)/i.test(raw)) {
    return 'legal';
  }
  // Has volume/issue pattern like ", 23(4), 56-78." → journal
  if (/,\s*\d+\s*\(\s*\d+[a-z]?\s*\)\s*,\s*[A-Za-z]?\d/.test(raw)) return 'journal';
  // Has "doi.org" or "10.xxx/" with vol/issue
  if (/\bdoi\.org\/10\.\d{4,9}\//.test(txt) && /[,\s]\d+\s*[,(]/.test(raw)) return 'journal';
  // Has URL → webpage if no journal indicators
  if (/https?:\/\//.test(txt) && !/,\s*\d+\(\d+\)/.test(txt)) return 'webpage';
  // Edited book chapter ("In ... (Ed.")
  if (/\bIn\s+[A-Z][^,]*,?\s+[A-Z]\.[A-Z .]*\s*\(Eds?\.\)/.test(raw) || /\bIn\s+[A-Z][^.]+\(Eds?\.\)/.test(raw)) return 'chapter';
  // Has "Press", "Publishers", "Publishing", common publisher endings
  if (/(Press|Publishing|Publishers|Sons|Routledge|Wiley|Elsevier|Sage|Springer|Tindall|Livingstone|Stationery Office|HMSO|TSO)\.?\s*(?:https?|$)/i.test(raw)) return 'book';
  return 'unknown';
}

function buildFixRules() {
  return [
    // HTML entity decoding — MUST run first so downstream rules see literal
    // characters (especially "&" from &amp;) rather than encoded entities.
    {
      name: 'Decoded HTML entities (e.g. &amp; → &)',
      pattern: /&(amp|lt|gt|quot|apos|#39|nbsp);/g,
      replace: (m, entity) => {
        const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
        return map[entity] !== undefined ? map[entity] : m;
      },
      highlightGroup: 0,
    },
    // Author conjunction
    {
      name: 'Replaced "and" with "&" between authors',
      pattern: /([A-Z]\.(?:\s+[A-Z]\.)*)(\s+and\s+)([A-Z][\p{L}'’\-]+,\s*[A-Z]\.)/gu,
      replace: '$1 & $3',
      highlightGroup: 2,
    },
    // "n.d." variants
    {
      name: 'Standardised "n.d." (no date) format',
      pattern: /\(\s*(nd|n\.d|N\.D\.?|N\.\s*d)\s*\)/g,
      replace: '(n.d.)',
      highlightGroup: 1,
    },
    // Comma between author and year — "Smith, J., (2020)" → "Smith, J. (2020)"
    {
      name: 'Removed comma between author and year',
      pattern: /([A-Z]\.)(,)(\s*\((?:\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[^)]+)?|n\.d\.|in\s+press)\))/g,
      replace: '$1$3',
      highlightGroup: 2,
    },
    // Missing full stop after year-paren before title
    {
      name: 'Added full stop after year',
      pattern: /(\((?:\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[^)]+)?|n\.d\.|in\s+press)\))(\s+[A-Z])/g,
      replace: '$1.$2',
      highlightGroup: 1,
    },
    // Missing periods after author initials.
    // Must run AFTER comma-before-year fix so the lookahead is reliable.
    {
      name: 'Added full stops after author initials',
      // Surname, then 1-3 single capital letters (each possibly already
      // followed by a period) before a comma/&/year-paren.
      pattern: /(\b[\p{L}][\p{L}'’\-\s]*?,)\s+((?:[A-Z]\.?\s*){1,4})(?=,\s*[A-Z]|\s*&|\s+\(|\s*$)/gu,
      replace: (m, surname, letters) => {
        const initialsList = letters.match(/[A-Z]/g) || [];
        if (initialsList.length === 0) return m;
        // Already perfect "A. B." form? Skip.
        const expected = initialsList.map(l => l + '.').join(' ');
        if (letters.trim() === expected) return m;
        // Make sure we don't catch "Smith, John" - John has lowercase letters
        // (regex already excludes by only matching [A-Z]\.?\s*).
        return `${surname} ${expected}`;
      },
      highlightGroup: 2,
      // Only fix when the captured "letters" is missing a period somewhere.
      condition: (m, surname, letters) => {
        if (!letters) return false;
        const initialsList = letters.match(/[A-Z]/g) || [];
        if (initialsList.length === 0) return false;
        const expected = initialsList.map(l => l + '.').join(' ');
        return letters.trim() !== expected;
      },
    },
    // No space between initials: "Smith, J.K." → "Smith, J. K."
    {
      name: 'Added spaces between initials',
      pattern: /(,\s*[A-Z]\.)([A-Z]\.)/g,
      replace: '$1 $2',
      highlightGroup: 0,
    },
    // dx.doi.org → doi.org
    {
      name: 'Modernised DOI URL (removed "dx.")',
      pattern: /(?:https?:\/\/)?dx\.doi\.org/gi,
      replace: 'https://doi.org',
      highlightGroup: 0,
    },
    // http://doi.org → https://doi.org
    {
      name: 'Updated http:// to https:// on DOI URL',
      pattern: /http:\/\/doi\.org/gi,
      replace: 'https://doi.org',
      highlightGroup: 0,
    },
    // "doi: 10.xxx" → "https://doi.org/10.xxx"
    {
      name: 'Reformatted "doi:" prefix as full URL',
      pattern: /\bdoi\s*:\s*(10\.\d{4,9}\/[^\s,]+)/gi,
      replace: 'https://doi.org/$1',
      highlightGroup: 0,
    },
    // "Retrieved from https://doi.org" → "https://doi.org"
    {
      name: 'Removed unneeded "Retrieved from" before DOI',
      pattern: /Retrieved\s+from\s+(https?:\/\/(?:dx\.)?doi\.org)/gi,
      replace: '$1',
      highlightGroup: 0,
    },
    // "pp." in journal pages: "22(5), pp. 286-290" → "22(5), 286-290"
    {
      name: 'Removed "pp." from journal page range',
      pattern: /(\d+\s*\(\d+[a-z]?\)\s*,\s*)(pp?\.\s*)(\d)/gi,
      replace: '$1$3',
      highlightGroup: 2,
    },
    // Place of publication before publisher: ". London: Publisher" → ". Publisher"
    {
      name: 'Removed place of publication',
      pattern: new RegExp(
        `(\\.\\s+)(${KNOWN_PLACES_RE})(\\s*:\\s+)([A-Z][\\w\\s&'’.\\-,]+?)(\\.?\\s*(?:https?:\\/\\/\\S+)?\\s*)$`,
        'u'
      ),
      replace: '$1$4$5',
      highlightGroup: 2,
    },
    // Edition format: "(15th Edition)" / "(2nd Ed)" → "(Nth ed.)"
    {
      name: 'Reformatted edition to "(Nth ed.)"',
      pattern: /\((\d+)(st|nd|rd|th)?\s+(Ed|Edition|EDITION|ED)\.?\)/g,
      replace: (m, num, ord) => `(${num}${ord || ordinalSuffix(num)} ed.)`,
      highlightGroup: 3,
    },
    // "[Online]" / "(Online)" markers (APA 7 doesn't use these)
    {
      name: 'Removed "[Online]" / "(Online)" marker',
      pattern: /\s*[\[(]\s*Online\s*[\])]\s*/gi,
      replace: ' ',
      highlightGroup: 0,
    },
    // Bare DOI at end of reference (not already inside a URL)
    {
      name: 'Formatted bare DOI as full URL',
      pattern: /(^|[^/])(\b10\.\d{4,9}\/[^\s,]+)\s*$/g,
      replace: '$1https://doi.org/$2',
      highlightGroup: 2,
    },
    // Year not in parentheses (Harvard style: "Smith, J., 2013. Title")
    // Must run AFTER Harvard "and" → "&" so multi-author works in one pass.
    {
      name: 'Wrapped Harvard-style year in parentheses',
      pattern: /^([\p{L}][\p{L}'’\-,\s.&]+?[A-Z]\.),\s+(\d{4}[a-z]?)\.\s+(?=[A-Z])/u,
      replace: '$1 ($2). ',
      highlightGroup: 2,
    },
    // Missing comma between journal name and volume number
    // e.g. "British Journal of Nursing 22(5):" → "British Journal of Nursing, 22(5):"
    {
      name: 'Added comma between journal name and volume',
      pattern: /(\.\s+[\p{L}][\p{L}\s'’&\-]+?)\s+(\d+\s*\(\d+[a-z]?\))(\s*[,:]\s*[A-Za-z]?\d)/u,
      replace: '$1, $2$3',
      highlightGroup: 0,
    },
    // Colon between volume/issue and pages → comma
    // e.g. "22(5): 286-290" → "22(5), 286-290"
    {
      name: 'Replaced colon between issue and pages with a comma',
      pattern: /(\d+\s*\(\d+[a-z]?\))\s*:\s*([A-Za-z]?\d)/g,
      replace: '$1, $2',
      highlightGroup: 0,
    },
    // Double punctuation: "?." or "!." → just "?" or "!"
    // (when a title ends in ?/! the formatter sometimes appends an extra full stop)
    {
      name: 'Removed extra full stop after "?" or "!"',
      pattern: /([?!])\./g,
      replace: '$1',
      highlightGroup: 0,
    },
    // Oxford comma before "&" when 3+ authors
    // Detects ", LastButOne, X. & Last, Y." — i.e. there's a preceding
    // "(comma)(name)(comma)(initial)" pair, signalling 3+ authors total.
    {
      name: 'Added Oxford comma before "&" (3+ authors)',
      pattern: /(?<=,\s+[\p{L}][\p{L}'’\-]+,\s*[A-Z]\.(?:\s+[A-Z]\.)*)(\s+)(&\s+(?=[\p{L}]))/gu,
      replace: ', $2',
      highlightGroup: 2,
    },
    // Retrieval date missing comma before "from"
    // "Retrieved March 1, 2026 from URL" → "Retrieved March 1, 2026, from URL"
    {
      name: 'Added comma after retrieval date',
      pattern: /(Retrieved\s+\w+\s+\d{1,2},\s+\d{4})\s+(from\s+https?:)/g,
      replace: '$1, $2',
      highlightGroup: 0,
    },
    // Title-case article/book/webpage titles → sentence case.
    // The title is everything between "(Year)." and the next "." / "?" / "!"
    // before a capital letter or URL. (Question/exclamation are valid title
    // terminators — without them, lazy matching over-extends into the
    // journal name when the title ends in "?".)
    // The condition only fires when toSentenceCase actually changes the
    // captured text (i.e. it really is title-cased).
    // Run LAST so earlier structural fixes (entities, punctuation) are in
    // place first.
    {
      name: 'Converted title to sentence case',
      pattern: /(\((?:\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[^)]+)?|n\.d\.|in\s+press)\)\.\s+)(.+?)([.?!])(?=\s+(?:[A-Z]|https?:))/u,
      replace: (m, p1, title, endChar) => p1 + toSentenceCase(title) + endChar,
      highlightGroup: 2,
      condition: (m, p1, title) => {
        if (!title) return false;
        // Skip titles that already look sentence-cased
        return toSentenceCase(title) !== title;
      },
    },
    // Final title in book/webpage: "Title." at very end (no trailing capital
    // because URL didn't follow, or URL came earlier). Pattern: after
    // year-paren-period, up to the LAST period before end-of-string.
    {
      name: 'Converted trailing title to sentence case',
      pattern: /(\((?:\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[^)]+)?|n\.d\.|in\s+press)\)\.\s+)([^.]+)(\.\s*)$/u,
      replace: (m, p1, title, end) => p1 + toSentenceCase(title) + end,
      highlightGroup: 2,
      condition: (m, p1, title) => {
        if (!title) return false;
        return toSentenceCase(title) !== title;
      },
    },
  ];
}

function autoFix(raw) {
  const rules = buildFixRules();
  const errorRanges = []; // [start, end] in raw
  const applied = [];
  let fixed = raw.trim();

  // Pre-normalisation: curly quotes, en/em dashes, NBSPs
  const beforeNorm = fixed;
  fixed = fixed
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/ /g, ' ');
  if (fixed !== beforeNorm) applied.push('Normalised curly quotes / en-em dashes');

  for (const rule of rules) {
    // 1. Detect issues in the ORIGINAL text and record highlight positions.
    const detectRe = new RegExp(rule.pattern.source, rule.pattern.flags);
    let m;
    while ((m = detectRe.exec(raw)) !== null) {
      if (rule.condition && !rule.condition(...m)) {
        if (!detectRe.global) break;
        if (m.index === detectRe.lastIndex) detectRe.lastIndex++;
        continue;
      }
      const grpIdx = (rule.highlightGroup !== undefined) ? rule.highlightGroup : 0;
      const grpStr = m[grpIdx];
      if (grpStr) {
        // Find this group's position within the overall match
        const offsetInMatch = grpIdx === 0 ? 0 : m[0].indexOf(grpStr);
        if (offsetInMatch >= 0) {
          const grpStart = m.index + offsetInMatch;
          errorRanges.push([grpStart, grpStart + grpStr.length, rule.name]);
        }
      }
      if (!detectRe.global) break;
      if (m.index === detectRe.lastIndex) detectRe.lastIndex++;
    }

    // 2. Apply the fix to the working text.
    const before = fixed;
    fixed = fixed.replace(rule.pattern, (...args) => {
      if (rule.condition && !rule.condition(...args)) return args[0];
      if (typeof rule.replace === 'function') return rule.replace(...args);
      // String replacement — emulate $1/$2 via captured args
      let out = rule.replace;
      for (let i = args.length - 3; i >= 1; i--) {
        out = out.replace(new RegExp('\\$' + i, 'g'), args[i] !== undefined ? args[i] : '');
      }
      return out;
    });
    if (fixed !== before) applied.push(rule.name);
  }

  // Collapse double spaces left behind by removals
  const beforeCollapse = fixed;
  fixed = fixed.replace(/[ \t]{2,}/g, ' ').replace(/\s+\./g, '.').trim();
  // Don't report whitespace cleanup as a separate change — quiet fix
  void beforeCollapse;

  return { fixed, applied, errorRanges };
}

function renderHighlightedOriginal(raw, errorRanges, italicRanges, linkRanges) {
  if (!raw) return '';
  errorRanges = errorRanges || [];
  italicRanges = italicRanges || [];
  linkRanges = linkRanges || [];

  const n = raw.length;
  const ital = new Array(n).fill(false);
  const mark = new Array(n).fill(false);
  const markName = new Array(n).fill(null);
  const href = new Array(n).fill(null);

  for (const [s, e] of italicRanges) {
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) ital[i] = true;
  }
  for (const [s, e, name] of errorRanges) {
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) {
      mark[i] = true;
      if (markName[i] && name && markName[i] !== name) {
        if (!markName[i].includes(name)) markName[i] += '; ' + name;
      } else {
        markName[i] = name || markName[i];
      }
    }
  }
  for (const [s, e, h] of linkRanges) {
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) {
      if (!href[i]) href[i] = h;
    }
  }

  let html = '';
  let i = 0;
  while (i < n) {
    const it = ital[i], mk = mark[i], hr = href[i], mn = markName[i];
    let j = i + 1;
    while (j < n && ital[j] === it && mark[j] === mk && href[j] === hr && markName[j] === mn) j++;
    const chunk = escHTML(raw.substring(i, j));
    let inner = chunk;
    if (it) inner = `<i>${inner}</i>`;
    if (mk) {
      const titleAttr = mn ? ` title="${escHTML(mn)}"` : '';
      inner = `<mark${titleAttr}>${inner}</mark>`;
    }
    if (hr) inner = `<a href="${escHTML(hr)}" target="_blank" rel="noopener">${inner}</a>`;
    html += inner;
    i = j;
  }
  return html;
}

function renderFixedHTML(plainText, italicHints) {
  if (!plainText) return '';
  const text = plainText;
  const n = text.length;
  const italicRanges = [];

  // ── Heuristic 1: Journal pattern — italicise journal name + volume ──
  const journalMatch = text.match(/(\.\s+)([A-Z][\p{L}\s'’&\-]{1,90}?)(,\s+)(\d+)(\(\d+[a-z]?\))?(\s*,\s*[A-Za-z]?\d)/u);
  let journalDetected = false;
  if (journalMatch) {
    const journal = journalMatch[2];
    if (!/\b(?:Press|Publishers?|Publishing|Edition|ed\.)\b/i.test(journal)) {
      const idx0 = journalMatch.index + journalMatch[1].length;
      italicRanges.push([idx0, idx0 + journal.length]);
      const idx1 = idx0 + journal.length + journalMatch[3].length;
      italicRanges.push([idx1, idx1 + journalMatch[4].length]);
      journalDetected = true;
    }
  }

  // ── Heuristic 2: Book/webpage title (when no journal pattern) ──
  if (!journalDetected) {
    const titleMatch = text.match(/(\((?:\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[^)]+)?|n\.d\.|in\s+press)\)\.\s+)([^.?!<]+?)([.?!])/u);
    if (titleMatch) {
      const title = titleMatch[2];
      if (!/https?:\/\//.test(title) && title.length <= 250) {
        const start = titleMatch.index + titleMatch[1].length;
        italicRanges.push([start, start + title.length]);
      }
    }
  }

  // ── User-supplied hints (from contenteditable paste) ──
  // The hint substring may not match the fixed text exactly (autoFix might
  // have sentence-cased a title). Try exact, then case-insensitive.
  if (italicHints && italicHints.length) {
    const lower = text.toLowerCase();
    for (const rawHint of italicHints) {
      const hint = String(rawHint || '').trim();
      if (hint.length < 2) continue;
      let idx = text.indexOf(hint);
      if (idx < 0) idx = lower.indexOf(hint.toLowerCase());
      if (idx >= 0) italicRanges.push([idx, idx + hint.length]);
    }
  }

  // ── URL link ranges ──
  const linkRanges = [];
  const urlRe = /https?:\/\/[^\s,;)\]<>"']+/g;
  let m;
  while ((m = urlRe.exec(text)) !== null) {
    // Trim trailing sentence punctuation
    let end = m.index + m[0].length;
    while (end > m.index && /[.,;:!?)]/.test(text[end - 1])) end--;
    linkRanges.push([m.index, end, text.substring(m.index, end)]);
  }

  // ── Render using positional flags so italic + link nest correctly ──
  const ital = new Array(n).fill(false);
  const href = new Array(n).fill(null);
  for (const [s, e] of italicRanges) {
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) ital[i] = true;
  }
  for (const [s, e, h] of linkRanges) {
    for (let i = Math.max(0, s); i < Math.min(n, e); i++) {
      if (!href[i]) href[i] = h;
    }
  }

  let html = '';
  let i = 0;
  while (i < n) {
    const it = ital[i], hr = href[i];
    let j = i + 1;
    while (j < n && ital[j] === it && href[j] === hr) j++;
    let chunk = escHTML(text.substring(i, j));
    if (it) chunk = `<i>${chunk}</i>`;
    if (hr) chunk = `<a href="${escHTML(hr)}" target="_blank" rel="noopener">${chunk}</a>`;
    html += chunk;
    i = j;
  }
  return html;
}

// Collect user-supplied italic substrings for use as hints when rendering
// the fixed version.

function getItalicHints(r) {
  if (!r || !r.italicRanges || !r.raw) return [];
  return r.italicRanges
    .map(([s, e]) => r.raw.substring(s, e).trim())
    .filter(s => s.length >= 2);
}

function checkReference(raw) {
  const issues = [];
  const text = raw.trim();
  if (!text) return { raw, type: 'empty', issues };

  // Normalise comparison version (curly quotes etc already normalised in splitReferences)
  const type = classifyRef(text);

  // ───── 1. Year / date format ─────
  // Accepts (2020), (2020a), (2020, February 13), (2002-2008), (2015-present),
  // (n.d.), (in press).
  const yearParenMatch = text.match(/\((\d{4}[a-z]?(?:-(?:\d{4}|present))?(?:,\s*[A-Z][a-z]+(?:\s+\d{1,2})?)?|n\.\s*d\.?|in\s+press)\)/i);
  if (!yearParenMatch) {
    // Try to find a bare 4-digit year not in parens
    const bareYear = text.match(/\b(19|20)\d{2}\b/);
    if (bareYear) {
      issues.push({
        severity: 'error',
        message: 'Year should be in parentheses immediately after the author block.',
        ruleRef: 'HSK §2.1, §2.3',
        suggestion: `Wrap the year: (${bareYear[0]})`
      });
    } else {
      // Check for n.d. without parens
      if (/\bn\.\s*d\.?\b/i.test(text) && !/\(n\.\s*d\.?\)/i.test(text)) {
        issues.push({
          severity: 'error',
          message: '"n.d." (no date) must be in parentheses.',
          ruleRef: 'HSK §1.5, §2.1',
          suggestion: 'Write as (n.d.)'
        });
      } else {
        issues.push({
          severity: 'error',
          message: 'No year or date found. Every reference must include a year in parentheses (or "n.d.").',
          ruleRef: 'HSK §2.1'
        });
      }
    }
  } else {
    const yearStr = yearParenMatch[1];
    // Verify period directly after the closing paren of year
    const idx = yearParenMatch.index + yearParenMatch[0].length;
    if (text.charAt(idx) !== '.') {
      issues.push({
        severity: 'warning',
        message: 'A full stop should follow the closing parenthesis of the year, e.g. "(2020)."',
        ruleRef: 'HSK §2.3',
        suggestion: `Add a full stop after the year: ${yearParenMatch[0]}.`
      });
    }
    // n.d. variants: must be "n.d." with full stops (not "nd" or "n.d")
    if (/^n\.?\s*d\.?$/i.test(yearStr) && yearStr.toLowerCase() !== 'n.d.') {
      issues.push({
        severity: 'warning',
        message: '"No date" should be written as "n.d." (lowercase, with two full stops).',
        ruleRef: 'HSK §1.5'
      });
    }
  }

  // ───── 2. Author block ─────
  // Author block is everything before the year-in-parens
  let authorBlock = '';
  if (yearParenMatch) {
    authorBlock = text.substring(0, yearParenMatch.index).trim();
    // Trim trailing punctuation for analysis
    const ab = authorBlock.replace(/[.,;\s]+$/, '');
    if (!ab) {
      issues.push({
        severity: 'error',
        message: 'No author found before the year. References must begin with an author or organisation.',
        ruleRef: 'HSK §2.1'
      });
    } else {
      // Check trailing period: author block should end with "." before the year
      if (!/\.\s*$/.test(authorBlock)) {
        issues.push({
          severity: 'warning',
          message: 'The author block should end with a full stop before the year.',
          ruleRef: 'HSK §2.1, §2.3',
          suggestion: `Insert a full stop: "${ab}."`
        });
      }
      // Check for "and" between authors (should be & in reference list).
      // Only match the Harvard pattern: "Initial. and SurnameWord, Initial."
      // — this avoids false positives in corporate author names like
      // "Health and Care Professions Council".
      if (/[A-Z]\.\s+and\s+[A-Z][\p{L}'’\-]+,\s*[A-Z]/u.test(ab)
          || /[A-Z]\.\s+and\s+[A-Z]\.\s/u.test(ab)) {
        issues.push({
          severity: 'error',
          message: 'In the reference list, multiple authors must be joined by "&", not "and".',
          ruleRef: 'HSK §1.3, §2.10',
          suggestion: 'Replace "and" with "&" before the last author.'
        });
      }
      // Check for "et al." in reference list (only allowed for 21+ authors via ellipsis pattern)
      if (/\bet\s+al\.?/i.test(ab) && !/\.{3,}/.test(ab)) {
        issues.push({
          severity: 'error',
          message: '"et al." is for in-text citations only. List up to 20 authors in the reference list (use … for 21+ authors).',
          ruleRef: 'HSK §1.3, §2.10'
        });
      }
      // Author format: each author should be "Surname, I." or "Surname, I. J."
      // Try to split authors by ", " (but Surnames may contain "von", "de", spaces, hyphens)
      // We'll split on the ampersand first to find the last author, then commas in the remainder
      const ampParts = ab.split(/,?\s*&\s*/);
      const authorsParsed = [];
      if (ampParts.length >= 2) {
        // Last is one author; rest may contain comma-separated authors
        const lastAuthor = ampParts[ampParts.length - 1].trim();
        const head = ampParts.slice(0, -1).join(' & '); // shouldn't happen with proper input
        // For the head we split into Surname-Initials pairs: pattern "Surname, I. J." separated by commas
        // Find all matches of /[A-Z][\w'’\-]+(?:\s+[A-Z][\w'’\-]+)*,\s*(?:[A-Z]\.\s*)+/g
        const authorRe = /[\p{L}][\p{L}'’\-\s]*?,\s*(?:[\p{L}]\.[ ]?)+/gu;
        const matches = head.match(authorRe) || [];
        matches.forEach(m => authorsParsed.push(m.trim().replace(/,\s*$/, '')));
        authorsParsed.push(lastAuthor);
      } else {
        // Single author or org
        authorsParsed.push(ab);
      }

      // Validate each individual author against the ORIGINAL author block
      // (with its trailing punctuation intact). This avoids false positives
      // caused by stripping the trailing period of the block.
      // Pattern: Surname (possibly multi-word) , Initial(s) [optional periods/spaces]
      const initialAuthorRe = /([\p{L}][\p{L}'’\-\s]*?),\s*([A-Z](?:[A-Z]|\.|\s)*?)(?=\s*(?:[,&)]|\s+\(|$))/gu;
      let am;
      const seenAuthors = new Set();
      while ((am = initialAuthorRe.exec(authorBlock)) !== null) {
        const fullMatch = am[0].trim().replace(/,\s*$/, '');
        if (seenAuthors.has(fullMatch)) continue;
        seenAuthors.add(fullMatch);
        const surname = am[1].trim();
        const initialPart = am[2].trim();

        // Full first name instead of initials?
        const fullName = fullMatch.match(/,\s+([A-Z][a-z]{2,})\b/);
        if (fullName) {
          issues.push({
            severity: 'warning',
            message: `Author "${fullMatch}" appears to include a full first name. Use initials only (e.g. "${surname}, ${fullName[1][0]}.").`,
            ruleRef: 'HSK §2.3, §2.7'
          });
          continue;
        }
        // No space between initials (e.g. "J.K." instead of "J. K.")
        if (/[A-Z]\.[A-Z]\./.test(initialPart)) {
          issues.push({
            severity: 'warning',
            message: `Initials in "${fullMatch}." should have spaces between them (e.g. "${surname}, J. K." not "${surname}, J.K.").`,
            ruleRef: 'HSK §2.3'
          });
        }
        // Each initial should have a trailing period
        // Strip spaces; expected pattern is "A." or "A.B." or "AB" — analyse each letter
        const letters = initialPart.match(/[A-Z]/g) || [];
        const dots = (initialPart.match(/\./g) || []).length;
        if (letters.length >= 1 && dots < letters.length) {
          const expected = letters.map(l => l + '.').join(' ');
          issues.push({
            severity: 'warning',
            message: `Each initial should be followed by a full stop. Use "${surname}, ${expected}".`,
            ruleRef: 'HSK §2.3'
          });
        }
      }

      // For 2+ authors, the last should be preceded by & — UNLESS the 21+-author
      // ellipsis pattern is in use (see HSK §2.10: ", …LastAuthor, X.").
      const commaAuthorMatches = (ab.match(/[\p{L}][\p{L}'’\-\s]*,\s*(?:[A-Z]\.[ ]?)+/gu) || []);
      const hasEllipsis = /\.{3,}|…/.test(ab);
      if (commaAuthorMatches.length >= 2 && !/&/.test(ab) && !hasEllipsis) {
        issues.push({
          severity: 'error',
          message: 'Multiple authors must be joined by "&" before the last name.',
          ruleRef: 'HSK §2.10',
          suggestion: 'Insert "&" before the last author: "..., & Last Author, X."'
        });
      }
    }
  } else {
    // Couldn't find year, can't check author block
  }

  // ───── 3. Common conjunction / punctuation issues ─────
  // " and " between two authors before year (Harvard-style)
  if (/[A-Z][a-z]+,\s*[A-Z]\.\s*and\s+[A-Z][a-z]+,\s*[A-Z]\./.test(text)) {
    // already flagged above; skip duplicate
  }
  // Comma after author block before year (Harvard-style: "Smith, J., (2020)")
  if (/,\s*\(\d{4}\)/.test(text)) {
    issues.push({
      severity: 'warning',
      message: 'Remove the comma between the author and the year — APA uses "Smith, J. (2020)." not "Smith, J., (2020)."',
      ruleRef: 'HSK §2.1'
    });
  }
  // No period between authors and year: "Smith, J (2020)"
  if (/[A-Z][a-z]+,\s*[A-Z]\s+\(\d{4}\)/.test(text)) {
    issues.push({
      severity: 'warning',
      message: 'Author initials must be followed by a full stop before the year, e.g. "Smith, J. (2020)".',
      ruleRef: 'HSK §2.3'
    });
  }

  // ───── 4. DOI / URL ─────
  const doiInTextMatch = text.match(/\b10\.\d{4,9}\/[^\s,)\]]+/);
  const hasDoiUrl = /https?:\/\/(?:dx\.)?doi\.org\/10\.\d{4,9}\//i.test(text);
  const hasPlainUrl = /https?:\/\/[^\s,)\]]+/.test(text);
  if (doiInTextMatch && !hasDoiUrl) {
    issues.push({
      severity: 'warning',
      message: `DOI should be presented as a full URL: https://doi.org/${doiInTextMatch[0]}`,
      ruleRef: 'HSK §2.1, §2.7'
    });
  }
  // http:// vs https:// for doi.org
  if (/http:\/\/(?:dx\.)?doi\.org/i.test(text)) {
    issues.push({
      severity: 'info',
      message: 'Prefer https://doi.org/… (not http://) for DOI URLs.',
      ruleRef: 'HSK §2.1'
    });
  }
  // dx.doi.org (legacy) — still works but APA 7 prefers doi.org
  if (/dx\.doi\.org/i.test(text)) {
    issues.push({
      severity: 'info',
      message: 'Use the modern format https://doi.org/… (dx.doi.org is the legacy form).',
      ruleRef: 'HSK §2.1'
    });
  }
  // "Retrieved from" with a DOI/static source — APA 7 omits "Retrieved from" unless date needed
  if (/Retrieved\s+from\s+https?:\/\/(?:dx\.)?doi\.org/i.test(text)) {
    issues.push({
      severity: 'warning',
      message: '"Retrieved from" is not needed before a DOI URL in APA 7. Just include the URL.',
      ruleRef: 'HSK §2.21'
    });
  }
  // "doi:" prefix instead of full URL
  if (/(?:^|\s)doi\s*:\s*10\.\d{4,9}/i.test(text)) {
    issues.push({
      severity: 'warning',
      message: 'Format the DOI as a hyperlink: https://doi.org/… (not "doi: 10.…").',
      ruleRef: 'HSK §2.1'
    });
  }

  // ───── 5. Journal-article specific checks ─────
  // The "pp." check is structural — fires whenever a vol(issue) pattern is
  // followed by pp.NN, regardless of whether the classifier voted "journal".
  if (/\d+\s*\(\d+[a-z]?\)\s*,\s*pp?\.\s*\d/i.test(text)) {
    issues.push({
      severity: 'error',
      message: 'Journal article page numbers should not be preceded by "pp." (that\'s only for book chapter pages).',
      ruleRef: 'HSK §2.7'
    });
  }
  if (type === 'journal') {
    // Look for volume(issue), pages — issue may include hyphens (e.g. "1-2"
    // for a combined issue) or be missing entirely.
    const volIssue = text.match(/,\s*\d+\s*\(\s*[\d-]+[a-z]?\s*\)\s*,\s*(?:Article\s+|[A-Za-z]?)\d/);
    const volOnly = text.match(/,\s*\d+\s*,\s*[A-Za-z]?\d/);
    const articleNum = /Article\s+[A-Za-z0-9]+/.test(text);
    if (!volIssue && !volOnly && !articleNum
        && !/Advance\s+Online\s+Publication/i.test(text)
        && !/in\s+press/i.test(text)) {
      issues.push({
        severity: 'info',
        message: 'Journal article appears to have no page range or article number. Add them if available — some online-only journals legitimately omit pages.',
        ruleRef: 'HSK §2.7'
      });
    }
    // Vol(Issue) without comma between journal and volume — "Journal 23(4)" should be "Journal, 23(4)"
    if (/[a-z]\s+\d+\s*\(\d+[a-z]?\)\s*[,:]/i.test(text)) {
      issues.push({
        severity: 'warning',
        message: 'Place a comma between the journal name and the volume number, e.g. "British Journal of Nursing, 22(5)…".',
        ruleRef: 'HSK §2.7'
      });
    }
  }

  // ───── 6. Book-specific checks ─────
  if (type === 'book') {
    // Place of publication included? (APA 7 omits publisher location)
    // Heuristic: ". Place: Publisher." at end where Place is a known city name.
    const KNOWN_PLACES_RE = /^(London|Oxford|Cambridge|Edinburgh|Manchester|Glasgow|Liverpool|Birmingham|Bristol|Sheffield|Leeds|Belfast|Cardiff|Dublin|New York|Paris|Berlin|Geneva|Boston|Chicago|San Francisco|Los Angeles|Washington(?:,?\s*DC)?|Sydney|Melbourne|Toronto|Singapore|Hong Kong|Tokyo|Hertfordshire|Hatfield|Switzerland|Basingstoke|Houndmills|Thousand Oaks|Mahwah|Hoboken|Malden|Chichester|Harlow)$/;
    const placeColonMatch = text.match(/\.\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*:\s+([A-Z][\w\s&'’.\-,]+?)\.?\s*(?:https?:\/\/\S+\s*)?$/u);
    if (placeColonMatch && KNOWN_PLACES_RE.test(placeColonMatch[1])) {
      issues.push({
        severity: 'warning',
        message: `APA 7 does not include the place of publication. Remove "${placeColonMatch[1]}:" before "${placeColonMatch[2].trim()}".`,
        ruleRef: 'HSK §2.3'
      });
    }
    // Edition format check: should be "(2nd ed.)" with lowercase "ed."
    const badEd = text.match(/\((\d+)(?:st|nd|rd|th)?\s+(Ed|Edition)\.?\)/);
    if (badEd) {
      issues.push({
        severity: 'warning',
        message: `Edition should be abbreviated lowercase: use "(${badEd[1]}${ordinalSuffix(badEd[1])} ed.)" not "(${badEd[1]} ${badEd[2]}.)".`,
        ruleRef: 'HSK §2.1, §2.3'
      });
    }
    // No publisher detected for book?
    const tail = text.replace(/https?:\/\/\S+/g, '').replace(/\.$/, '').trim();
    if (!/(Press|Publishing|Publishers|Routledge|Wiley|Elsevier|Sage|Springer|Tindall|Livingstone|Stationery Office|HMSO|TSO|Sons|Books|Ltd|Limited)\.?$/i.test(tail)) {
      // weak check; only warn if no other sign of publisher
      // skip — too noisy
    }
  }

  // ───── 7. Webpage / online source ─────
  if (type === 'webpage' || type === 'unknown') {
    if (/Retrieved\s+from\s+http/i.test(text) && !/Retrieved\s+\w+\s+\d{1,2},\s+\d{4}\s+from/i.test(text)) {
      // "Retrieved from URL" without date — APA 7 doesn't need "Retrieved from" unless date is required
      issues.push({
        severity: 'info',
        message: '"Retrieved from" is only needed before the URL when the content is likely to change (and then a retrieval date should be included). Otherwise just give the URL.',
        ruleRef: 'HSK §2.21'
      });
    }
    if (hasPlainUrl && !hasDoiUrl && !/^\s*https?:\/\//i.test(text)) {
      // Check that URL appears at end
      const urlAtEnd = /https?:\/\/\S+\.?\s*$/.test(text);
      if (!urlAtEnd) {
        // not necessarily wrong, skip
      }
    }
  }

  // ───── 8. Square brackets / labels (for media etc.) ─────
  // Not a strong check — skip

  // ───── 9. Trailing punctuation ─────
  // Reference should end with "." OR a URL (no trailing period required after URL per APA)
  const endsOK = /[.\]]\s*$/.test(text) || /https?:\/\/\S+$/i.test(text);
  if (!endsOK) {
    issues.push({
      severity: 'warning',
      message: 'Reference should end with a full stop (or a URL).',
      ruleRef: 'HSK §2.1'
    });
  }

  // ───── 10. Title case checks ─────
  // After year + ". ", expect article/book title
  if (yearParenMatch) {
    const afterYear = text.substring(yearParenMatch.index + yearParenMatch[0].length).trim().replace(/^\.\s*/, '');
    // First sentence-like chunk up to ". " or ". <Capital> " is the title
    const titleEndIdx = (() => {
      // Title ends at the first ". " followed by a capital letter, or "? " or "! "
      const m = afterYear.match(/^.+?[.!?](?:\s|$)/);
      return m ? m[0].length : afterYear.length;
    })();
    const title = afterYear.substring(0, titleEndIdx).replace(/[.!?]\s*$/, '').trim();
    if (title) {
      // Check excessive capitalisation in article/book title
      // Count words that start with uppercase that aren't first/proper/acronym
      const words = title.split(/\s+/);
      let suspiciousCaps = 0;
      let firstWordSeen = false;
      let prevWord = '';
      for (const w of words) {
        const clean = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
        if (!clean) continue;
        if (!firstWordSeen) { firstWordSeen = true; prevWord = w; continue; }
        // After colon — capital is allowed
        if (/[:!?]$/.test(prevWord)) { prevWord = w; continue; }
        // All-caps acronym is fine
        if (clean === clean.toUpperCase() && clean.length >= 2 && /[A-Z]/.test(clean)) { prevWord = w; continue; }
        if (ACRONYMS.has(clean.toUpperCase())) { prevWord = w; continue; }
        // Short connector words capitalised look suspicious
        if (/^[A-Z][a-z]/.test(clean)) {
          // Could be proper noun. Only flag if word is a common minor word like Of, In, To, A, An, And, The
          if (['Of','In','To','A','An','And','The','For','On','At','By','With','From'].includes(clean)) {
            suspiciousCaps++;
          } else {
            // Could still be wrong title case but might be proper noun — count loosely
            suspiciousCaps += 0.3;
          }
        }
        prevWord = w;
      }
      if (suspiciousCaps >= 2) {
        issues.push({
          severity: 'info',
          message: 'Article/book title looks like it may be in title case. APA 7 requires sentence case: only the first word (and first word after a colon, plus proper nouns) is capitalised.',
          ruleRef: 'HSK §2.3, §2.7'
        });
      }
    }
  }

  // ───── 11. Detect "[Online]" / "(Online)" annotations no longer used in APA 7 ─────
  if (/\[Online\]|\(Online\)/.test(text) && !/\[(?:Video|Film|Audio|Tweet|Infographic|Poster|Photograph|Online streaming video|Software|Database|Tweet)\]/i.test(text)) {
    issues.push({
      severity: 'warning',
      message: '"[Online]" / "(Online)" is not used in APA 7th. Remove and rely on the URL/DOI to signal online access.',
      ruleRef: 'HSK §2.1'
    });
  }

  // ───── 12. Detect "p." in journal pages ─────
  if (type === 'journal' && /,\s*p\.\s*\d+/i.test(text)) {
    issues.push({
      severity: 'error',
      message: 'Do not prefix journal page numbers with "p." (only book chapter page numbers use "pp.").',
      ruleRef: 'HSK §2.7'
    });
  }

  return { raw, type, issues };
}

// CommonJS export for Node.js testing.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ACRONYMS, KNOWN_PLACES_RE,
    escHTML, toSentenceCase, toTitleCase,
    formatAuthorName, ensureEndsWithPeriod, formatAuthors,
    ordinalSuffix, endsWithSentenceTerminator,
    formatRefHTML, formatRefPlain, sortRefs,
    splitReferences, extractTextAndItalics, extractRefsFromRichInput,
    classifyRef, buildFixRules, autoFix,
    renderHighlightedOriginal, renderFixedHTML, getItalicHints,
    checkReference,
  };
}
