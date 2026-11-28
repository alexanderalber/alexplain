// Slide templates for ?edit: "New after" inserts the first one, the template
// chooser (Shift+N) any of them. Each source is one complete <slide> block in
// the house style (engine/REFERENCE.md, "Style"): one statement, no running
// text, colours only through variables, no ids. Lines inside are indented
// relative to <slide>; edit.js indents the block to the deck's own indent
// before it is inserted.
//
// Pictures and demos point at the placeholders the engine ships
// (engine/placeholder.svg, engine/placeholder-demo.html), so a new slide never
// shows a missing file. The paths are written as "engine/..."; withEngine()
// puts in the deck's actual engine folder (the tour loads it from ../../engine/).
// The deck warns about every placeholder that is still in the talk
// (core/check.js placeholderKind, warn.js).
// No DOM access here, so the Node selftests can import this file directly.

export const TEMPLATES = [
  {
    id: 'text', label: 'Text', hint: 'a heading and one sentence',
    source: `<slide>
  <h1>Heading</h1>
  <p>One statement.</p>
</slide>`,
  },
  {
    id: 'list', label: 'List', hint: 'a heading and three short points',
    source: `<slide>
  <h1>Heading</h1>
  <ul>
    <li>First point</li>
    <li>Second point</li>
    <li>Third point</li>
  </ul>
</slide>`,
  },
  {
    id: 'statement', label: 'Statement', hint: 'one centred sentence, no title',
    source: `<slide>
  <h2>One sentence that carries the slide.</h2>
</slide>`,
  },
  {
    id: 'split', label: 'Text and picture', hint: 'picture on the left, a sentence on the right',
    source: `<slide layout="split">
  <h1>Heading</h1>
  <img src="engine/placeholder.svg" alt="">
  <p>One sentence beside it.</p>
</slide>`,
  },
  {
    id: 'picture', label: 'Picture', hint: 'a heading and a picture whose colours glow into the background',
    source: `<slide>
  <h1>Heading</h1>
  <img src="engine/placeholder.svg" ambient alt="">
</slide>`,
  },
  {
    id: 'panel', label: 'Picture with a panel', hint: 'full-bleed picture, one sentence on a smoke panel',
    source: `<slide layout="full" bare>
  <img src="engine/placeholder.svg" alt="">
  <div class="smoke" at="160 680">
    <p>A sentence over the picture</p>
    <p class="muted">and a quieter second line</p>
  </div>
</slide>`,
  },
  {
    id: 'notes', label: 'Picture with notes', hint: 'full-bleed picture, three short notes placed on it',
    source: `<slide layout="full" bare>
  <img src="engine/placeholder.svg" alt="">
  <p class="milk" at="160 160">First note</p>
  <p class="milk" at="1220 560">Second note</p>
  <p class="smoke" at="420 820">Third note</p>
</slide>`,
  },
  {
    id: 'section', label: 'Section', hint: 'chapter title, in the look the skin gives chapters',
    source: `<slide type="chapter">
  <h2>Chapter</h2>
</slide>`,
  },
  {
    id: 'quote', label: 'Quote', hint: 'a quotation in large type, with its source',
    source: `<slide type="quote">
  <blockquote>A sentence worth quoting.</blockquote>
  <cite>Name, where it was said</cite>
</slide>`,
  },
  {
    id: 'columns', label: 'Two columns', hint: 'two short texts side by side, for a comparison',
    source: `<slide layout="split">
  <h1>Heading</h1>
  <div>
    <p class="muted">Before</p>
    <p>One sentence on this side.</p>
  </div>
  <div>
    <p class="muted">After</p>
    <p>One sentence on that side.</p>
  </div>
</slide>`,
  },
  {
    id: 'demo', label: 'Demo', hint: 'a heading and a live page (replace the placeholder with demos/NAME.html)',
    source: `<slide>
  <h1>Heading</h1>
  <demo src="engine/placeholder-demo.html"></demo>
</slide>`,
  },
];

// The template with that id, or undefined.
export const templateById = id => TEMPLATES.find(t => t.id === id);

// source with every src="engine/..." pointing into dir instead (the folder of
// the deck's engine as the page links it, ending in "/"; "engine/" leaves the
// source as it is).
export function withEngine(source, dir = 'engine/') {
  const d = dir === '' || dir.endsWith('/') ? dir : dir + '/';
  return source.replace(/(\bsrc=")engine\//g, (_, a) => a + d);
}

// source indented for a file whose slides stand at indent (spaces or tabs):
// every line after the first gets it in front, blank lines stay empty.
export function indentSource(source, indent) {
  if (!indent) return source;
  return source.split('\n').map((l, i) => (i && l.trim() ? indent + l : l)).join('\n');
}

// The indent of the slides in a file, read from slide sources as the server
// gives them (from '<slide' to '</slide>'): the leading whitespace of the
// closing line of the first multi-line source, null if there is none.
export function slideIndent(sources) {
  for (const s of sources) {
    const lines = String(s).split(/\r?\n/);
    if (lines.length < 2) continue;
    const last = lines[lines.length - 1];
    if (/^\s*<\/slide>/i.test(last)) return last.match(/^[ \t]*/)[0];
  }
  return null;
}
