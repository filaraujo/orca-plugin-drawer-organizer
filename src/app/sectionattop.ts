/**
 * The section a side list marks (#382): the last of `heads` whose top has scrolled to within 80 px
 * of the window's, or the last one at the very bottom of the page. With none yet, the first when
 * `first`, else "". Heads not laid out (no height) don't count.
 */
export function sectionAtTop(heads: readonly HTMLElement[], first = false): string {
  if (!heads.length) return "";
  let at = first ? heads[0].dataset.section! : "";
  for (const el of heads) {
    const r = el.getBoundingClientRect();
    if (r.height && r.top <= 80) at = el.dataset.section!;
  }
  if (window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) at = heads[heads.length - 1].dataset.section!;
  return at;
}
