/** A request body that is JSON and no larger than `maxBytes`, or null.
 *  Stops reading at the limit, so a huge body never fills the memory. */
export async function readJson(
  request: Request,
  maxBytes: number,
): Promise<unknown | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = "";
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > maxBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}
