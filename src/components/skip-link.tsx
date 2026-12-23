/** First stop for the keyboard: jumps over the menu to `<main id="content">`. */
const SkipLink = ({ label }: { label: string }) => (
  <a
    href="#content"
    className="sr-only rounded-md bg-background px-4 py-2 font-medium text-foreground shadow-lg focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50"
  >
    {label}
  </a>
);

export { SkipLink };
