/** Runs the Worker's cron job once, so the resources library has content. */
export default async function fillLibrary() {
  const response = await fetch(
    `http://localhost:3000/cdn-cgi/local/scheduled?cron=${encodeURIComponent("*/10 * * * *")}`,
  );
  if (!response.ok)
    throw new Error(`The cron job failed: ${await response.text()}`);
}
