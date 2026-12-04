// Integer minor-unit arithmetic for the admin draft editor. Does not write prices.
export function parseNgnMinor(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2,"0"));
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
}
export function priceWithMarkup(sourceMinor, percent) {
  const source = Number(sourceMinor), basisPoints = parseNgnMinor(percent);
  if (!Number.isSafeInteger(source) || source < 0 || basisPoints === null || basisPoints > 100000) return null;
  const marked = (BigInt(source) * BigInt(10000 + basisPoints) + 5000n) / 10000n;
  if (marked > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return `${marked / 100n}.${String(marked % 100n).padStart(2,"0")}`;
}
