# Extract engine functions from the main HTML into engine.js.
# Uses line-based boundaries: a function/const block runs from its declaration
# line until the next top-level `function `/`const ` line, which is reliable
# because the source code keeps every top-level declaration at column 0.
import re
import os

SRC = r'C:/Users/Danny/Downloads/UH Refference List Checker/uh-reference-formatter.html'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'engine.js')

with open(SRC, 'r', encoding='utf-8') as f:
    full = f.read()

m = re.search(r'<script>([\s\S]*?)</script>', full)
script = m.group(1)
lines = script.split('\n')


def extract(marker):
    """Return the text of the block starting at `marker` up to the next
    top-level declaration (or async function)."""
    start = None
    for i, ln in enumerate(lines):
        if ln.startswith(marker):
            start = i
            break
    if start is None:
        return None
    end = len(lines)
    for j in range(start + 1, len(lines)):
        ln = lines[j]
        if (ln.startswith('function ')
                or ln.startswith('async function ')
                or ln.startswith('const ')
                or ln.startswith('let ')
                or ln.startswith('// ═')
                or ln.startswith('// ─── ')):
            end = j
            break
    # Trim trailing blank lines
    block = lines[start:end]
    while block and block[-1].strip() == '':
        block.pop()
    return '\n'.join(block) + '\n'


fn_names = [
    'function escHTML',
    'function toSentenceCase',
    'function toTitleCase',
    'function formatAuthorName',
    'function ensureEndsWithPeriod',
    'function formatAuthors',
    'function ordinalSuffix',
    'function endsWithSentenceTerminator',
    'function formatRefHTML',
    'function formatRefPlain',
    'function sortRefs',
    'function splitReferences',
    'function extractTextAndItalics',
    'function extractRefsFromRichInput',
    'function classifyRef',
    'function buildFixRules',
    'function autoFix',
    'function renderHighlightedOriginal',
    'function renderFixedHTML',
    'function getItalicHints',
    'function checkReference',
]

const_names = [
    'const ACRONYMS',
    'const KNOWN_PLACES_RE',
]

parts = [
    '// uh-reference-checker engine - extracted from the standalone HTML tool.',
    '// Reusable in both the browser (window-scoped functions, since these are',
    '// declared at script top-level) and Node.js (CommonJS export at the bottom).',
    '// Keep this file in sync with uh-reference-formatter.html if you edit one.',
    '',
]

missing = []
for name in const_names + fn_names:
    block = extract(name)
    if not block:
        missing.append(name)
        continue
    parts.append(block.rstrip())
    parts.append('')

if missing:
    print('MISSING:', missing)

parts.extend([
    '// CommonJS export for Node.js testing.',
    "if (typeof module !== 'undefined' && module.exports) {",
    '  module.exports = {',
    '    ACRONYMS, KNOWN_PLACES_RE,',
    '    escHTML, toSentenceCase, toTitleCase,',
    '    formatAuthorName, ensureEndsWithPeriod, formatAuthors,',
    '    ordinalSuffix, endsWithSentenceTerminator,',
    '    formatRefHTML, formatRefPlain, sortRefs,',
    '    splitReferences, extractTextAndItalics, extractRefsFromRichInput,',
    '    classifyRef, buildFixRules, autoFix,',
    '    renderHighlightedOriginal, renderFixedHTML, getItalicHints,',
    '    checkReference,',
    '  };',
    '}',
    '',
])

with open(OUT, 'w', encoding='utf-8') as f:
    f.write('\n'.join(parts))

print('Wrote', OUT, ':', os.path.getsize(OUT), 'bytes')
