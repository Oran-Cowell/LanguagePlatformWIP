/** Strip decorative / wrapping quotes from hint and clue strings for display. */
export function stripClueQuotes(s) {
  if (s == null || s === "") return "";
  let t = String(s).trim();
  const pairs = [
    ['"', '"'],
    ["'", "'"],
    ["\u201C", "\u201D"],
    ["\u00AB", "\u00BB"],
    ["\u201E", "\u201D"],
  ];
  let guard = 0;
  while (guard++ < 20 && t.length >= 2) {
    let stripped = false;
    for (const [a, b] of pairs) {
      if (t.startsWith(a) && t.endsWith(b)) {
        t = t.slice(a.length, t.length - b.length).trim();
        stripped = true;
        break;
      }
    }
    if (!stripped) break;
  }
  t = t.replace(/[\u00AB\u00BB\u201E\u201C\u201D]/g, "");
  return t.trim();
}
