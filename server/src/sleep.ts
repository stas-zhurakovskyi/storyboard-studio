/** Default timer for code that takes `sleep` as a parameter (tests pass an instant one). */
export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}
