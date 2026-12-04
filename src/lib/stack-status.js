// Presentation-only lifecycle derived from existing order fields. No renewal or billing writes.
export function isStackOrder(order) {
  return ["marketplace", "rental"].includes(String(order?.service_key || "").toLowerCase());
}
export function orderDate(value) {
  if (!value) return NaN;
  const date = typeof value?.toDate === "function" ? value.toDate() : value;
  if (typeof date === "object" && !(date instanceof Date)) return NaN;
  return new Date(date).getTime();
}
export function formatRemaining(end, now = Date.now()) {
  if (!Number.isFinite(end)) return "Expiry unknown";
  const ms = end - now;
  if (ms <= 0) return "Expired";
  if (ms < 60000) return "Less than 1 min left";
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes % 1440 / 60);
  const mins = minutes % 60;
  return days ? `${days}d ${hours}h left` : `${hours}h ${mins}m left`;
}
export function stackStatus(order, paid, now = Date.now()) {
  const states = [order?.status, order?.payment_status, order?.fulfillment_status, order?.subscription_status]
    .map(value => String(value || "").trim().toLowerCase());
  const start = orderDate(order?.service_starts_at || order?.starts_at || order?.provisioned_at);
  const end = orderDate(order?.service_ends_at || order?.ends_at || order?.expires_at);
  const ended = states.some(s => ["expired", "suspended", "cancelled", "canceled", "inactive", "refunded", "failed", "rejected"].includes(s));
  const days = Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 86400000)) : null;
  const progress = Number.isFinite(start) && Number.isFinite(end) && end > start
    ? Math.floor(Math.max(0, Math.min(1, (now - start) / (end - start))) * 100) : null;
  const good = ["active", "completed", "complete", "success", "successful", "fulfilled", "delivered"];
  const subscription = String(order?.subscription_status || "").trim().toLowerCase();
  const delivery = String(order?.fulfillment_status || "").trim().toLowerCase();
  const fulfilled = good.includes(subscription || delivery || states[0]) && (!delivery || good.includes(delivery));
  if (ended || (Number.isFinite(end) && end <= now)) return { bucket: "ended", label: "Ended / inactive", start, end, days, progress, access: false };
  if (!paid || !fulfilled || (Number.isFinite(start) && start > now)) return { bucket: "pending", label: "Awaiting activation", start, end, days, progress, access: false };
  if (!Number.isFinite(end)) return { bucket: "unknown", label: "Expiry not reported", start, end, days, progress, access: true };
  return { bucket: days <= 7 ? "expiring" : "active", label: days <= 7 ? "Expiring soon" : "Active", start, end, days, progress, access: true };
}
