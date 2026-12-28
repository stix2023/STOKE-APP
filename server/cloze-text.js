/** Cloze markup with the blanks filled in: {{c1::Honiara::city}} becomes Honiara. */
export function revealCloze(s) { let p; do { p = s; s = s.replace(/\{\{c[\d,]+::((?:(?!\{\{c)[\s\S])*?)(?:::(?:(?!\{\{c)[\s\S])*?)?\}\}/g, '$1'); } while (s !== p); return s; }
