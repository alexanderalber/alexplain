// <deck sans-src="...">: font files from the deck folder. A comma-separated
// list; each entry is a path, optionally followed by bold, italic or a
// weight 100 to 900. No DOM access here; deck.js registers the faces.

export function parseFontSources(text) {
  const faces = [], problems = [];
  for (const part of String(text ?? '').split(',')) {
    const [src, ...words] = part.trim().split(/\s+/);
    if (!src) continue;
    let weight = '400', style = 'normal';
    for (const w of words) {
      if (w === 'bold') weight = '700';
      else if (w === 'italic') style = 'italic';
      else if (/^[1-9]00$/.test(w)) weight = w;
      else problems.push(`sans-src: unbekannte Angabe "${w}" bei ${src}, erlaubt sind bold, italic oder 100 bis 900`);
    }
    faces.push({ src, weight, style });
  }
  return { faces, problems };
}
