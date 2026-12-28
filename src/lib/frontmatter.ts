/**
 * Splits off the header between two `---` lines at the start of a markdown
 * file. The visual editor would read it as a line and a heading and write it
 * back as such; the step files keep their category and resource in there, so
 * it is set aside while editing and put back on saving. Only a real header
 * counts, with a `name:` right below the first line: an earlier editor changed
 * some, and what it left must not be hidden together with the step below.
 */
export function splitFrontmatter(markdown: string): {
  header: string;
  body: string;
} {
  const header =
    markdown.match(
      /^\uFEFF?---[ \t]*\r?\n(?:(?=[\w-]+[ \t]*:)[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n\s*|$)/,
    )?.[0] ?? "";
  return { header, body: markdown.slice(header.length) };
}
