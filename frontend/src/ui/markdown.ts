// Markdown to safe HTML for the notes preview. marked parses (GitHub flavour, a
// single newline is a line break, as in the text box); DOMPurify removes anything
// that could run script, and images, so a note never loads anything from the web.
// Links open in a new tab.

import DOMPurify from 'dompurify';
import { marked } from 'marked';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node instanceof HTMLAnchorElement) {
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
  }
});

export function renderMarkdown(text: string): string {
  const html = marked.parse(text, { async: false, gfm: true, breaks: true });
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'style'] });
}
