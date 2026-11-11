// <tex> formulas, DOM-free: the source as the author wrote it, the options
// KaTeX gets and the wording of problems. The typesetting itself is the
// vendored KaTeX (engine/vendor/katex/), driven by engine/tex.js.

// The TeX source of a <tex> element from its text: every line trimmed, empty
// lines dropped, so the indentation and the line breaks of the HTML file do
// not matter. The lines are joined by a space; only a source with a %
// comment keeps its line breaks, since the comment ends at one.
export function texSource(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  return lines.join(lines.some(l => /(^|[^\\])%/.test(l)) ? '\n' : ' ');
}

// Options for katex.render. A formula with an error throws (engine/tex.js
// reports it as an engine warning and shows the source). The deck is the
// author's own file, so commands that write classes are allowed (trust:
// \htmlClass{accent}{...} takes the theme's colours), and the warnings about
// LaTeX compatibility are off (strict), there is no LaTeX here. Output is
// HTML only: no hidden MathML copy that would double the text in a PDF.
export function texOptions(block) {
  return { displayMode: !!block, throwOnError: true, output: 'html', strict: 'ignore', trust: true };
}

// KaTeX's error text for a warning: without its prefix and without the
// combining underlines that mark the place (a terminal does not show them).
export function texProblem(message) {
  return String(message ?? '').replace(/^KaTeX parse error:\s*/, '').replace(/\u0332/g, '').trim();
}

// An element inside <tex>: "<" directly followed by a letter started an HTML tag.
export function texTagProblem(name) {
  return `the formula contains the HTML tag <${name}>: a "<" directly followed by a letter starts a tag, write \\lt or &lt; or put a space after it`;
}
