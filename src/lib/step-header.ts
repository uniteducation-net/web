/**
 * What a step file says about itself in its first lines. An earlier editor
 * turned a line there into a heading ("## category: 1.3") and put backslashes
 * before underscores, so both forms are read.
 */
export function readStepHeader(content: string): {
  resource?: string;
  category?: string;
} {
  const head = content.split("\n").slice(0, 10).join("\n");
  const field = (name: string) =>
    head
      .match(new RegExp(`^(?:#+ )?${name}:\\s*(.+)$`, "m"))?.[1]
      ?.replace(/\\(.)/g, "$1")
      .trim() || undefined;
  return { resource: field("resource"), category: field("category") };
}
