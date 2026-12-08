/** Passes chunks through and counts their bytes. Fails the stream once more than `max` bytes pass. */
export function countBytes(max: number) {
  let count = 0;
  const stream = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      count += chunk.length;
      if (count > max) controller.error(new Error("Part too large"));
      else controller.enqueue(chunk);
    },
  });
  return { stream, count: () => count };
}
