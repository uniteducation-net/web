"use client";

// Thin client wrapper around react-markdown (matches the agent panel's
// usage). Frontmatter is already stripped and `[[wikilinks]]` already
// rewritten to real links by the server page.

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  // A wide table scrolls by itself, not the whole page.
  table: ({ node: _node, ...props }) => (
    <div
      role="group"
      aria-label="Table"
      tabIndex={0}
      className="overflow-x-auto"
    >
      <table {...props} />
    </div>
  ),
};

export function MarkdownView({ content }: { content: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {content}
    </ReactMarkdown>
  );
}
