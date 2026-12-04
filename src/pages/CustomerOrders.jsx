import {
  ArrowLeft,
  ShoppingBag,
  LoaderCircle,
  RefreshCw,
  AlertCircle,
  MessageCircle,
  Trash2,
  Search,
  ExternalLink,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { deleteMyUnpaidOrder, getCustomerOrders, refreshDigitalServiceOrder } from "../services/api";
import WhatsAppSupport from "../components/WhatsAppSupport";
import ServiceBrandMark from "../components/ServiceBrandMark";
import CustomerWorkspaceNav from "../components/CustomerWorkspaceNav";
import { socialDisplayStatus, socialTargetError } from "../../bukzex-shadex-catalog-worker/src/social-boost.js";
import "../components/SocialBoostCheckout.css";
import { isStackOrder, stackStatus, orderDate, formatRemaining } from "../lib/stack-status";
import { friendlyErrorMessage, purchaseErrorMessage } from "../lib/customer-errors";

const orderStatus = (order) => order?.service_key === "social" ? socialDisplayStatus(order) : order?.status || "pending";


function formatAmount(value) {
  const amount = Number(value || 0);

  return `₦${amount.toLocaleString()}`;
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(orderDate(value));

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString();
}

function getStatusClass(status) {
  const value = String(status || "pending").toLowerCase();

  if (
    value.includes("complete") ||
    value.includes("success") ||
    value === "completed" ||
    value === "active"
  ) {
    return "success";
  }

  if (
    value.includes("fail") ||
    value.includes("cancel") ||
    value.includes("reject") ||
    value.includes("refund") ||
    value.includes("expired") ||
    value === "failed"
  ) {
    return "failed";
  }

  return "pending";
}

function isPaidOrder(order) {
  const payment = String(order?.payment_status || "").toLowerCase();
  const states = [order?.payment_status, order?.status, order?.fulfillment_status]
    .map((value) => String(value || "").toLowerCase());

  if (["refunded", "failed", "cancelled", "canceled", "rejected", "expired"].includes(payment)) {
    return false;
  }
  if (states.some((value) => ["refunded", "failed", "cancelled", "canceled", "rejected", "expired"].includes(value))) {
    return false;
  }
  if (payment) {
    return ["paid", "confirmed", "complete", "completed", "success", "successful"].includes(payment);
  }
  return states.some((value) => ["paid", "confirmed", "complete", "completed", "success", "successful", "fulfilled", "delivered"].includes(value));
}

function canIssueReceipt(order) {
  if (order?.service_key === "social") return isPaidOrder(order) && socialDisplayStatus(order) === "completed";
  const status = String(order?.status || "").toLowerCase();
  const fulfillment = String(order?.fulfillment_status || "").toLowerCase();
  const payment = String(order?.payment_status || "").toLowerCase();
  const blocked = ["failed", "cancelled", "canceled", "refunded", "rejected", "expired"];

  if ([status, fulfillment, payment].some((value) =>
    blocked.some((word) => value.includes(word))
  )) return false;

  const completed = ["completed", "complete", "success", "successful", "fulfilled", "delivered"];
  return completed.includes(status) || completed.includes(fulfillment);
}

function receiptText(order) {
  return [
    "BUKZEX TRANSACTION RECEIPT",
    `Service: ${order.serviceName || order.service || "Service Order"}`,
    `Order reference: ${order.id || order.orderId || "—"}`,
    `Amount: ${formatAmount(order.amount)}`,
    `Date: ${formatDate(order.createdAt || order.created_at || order.date)}`,
    "Status: Completed",
    "BukzEx transaction receipt. Not a bank-issued receipt.",
  ].join("\n");
}

function printReceipt(order) {
  const text = receiptText(order);
  const popup = window.open("", "_blank");
  if (!popup) {
    window.alert("Allow pop-ups to print or save this receipt as PDF.");
    return;
  }

  const documentRef = popup.document;
  documentRef.title = "BukzEx Transaction Receipt";
  const style = documentRef.createElement("style");
  style.textContent = "body{font-family:Arial,sans-serif;max-width:650px;margin:55px auto;padding:20px;color:#172033}h1{font-size:24px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:16px/2 Arial,sans-serif}.note{font-size:12px;color:#666}";
  documentRef.head.appendChild(style);
  const heading = documentRef.createElement("h1");
  heading.textContent = "BukzEx Transaction Receipt";
  documentRef.body.appendChild(heading);
  const content = documentRef.createElement("pre");
  content.textContent = text;
  documentRef.body.appendChild(content);
  popup.focus();
  popup.print();
}

function canDeleteOrder(order) {
  const status = String(order?.status || "").toLowerCase();
  const paymentStatus = String(order?.payment_status || "").toLowerCase();
  return ["pending", "rejected", "failed"].includes(status)
    && (!paymentStatus || ["unpaid", "failed", "rejected"].includes(paymentStatus));
}

function getServiceEmail(order) {
  return order?.login_email ||
    order?.service_email ||
    order?.serviceEmail ||
    order?.fulfillment?.service_email ||
    order?.credentials?.email ||
    order?.email_address ||
    "";
}

function isHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function getCustomerAccessDetails(order) {
  const fields = [];

  const add = (key, label, value) => {
    if (value === null || value === undefined) return;
    const normalized = String(value).trim();
    if (!normalized) return;
    fields.push({ key, label, value: normalized });
  };

  const loginEmail = getServiceEmail(order);
  const assignedEmail =
    order?.assigned_email ||
    order?.email_address ||
    "";

  const password =
    order?.login_password ||
    order?.service_password ||
    order?.password ||
    order?.credentials?.password ||
    "";

  const starts =
    order?.service_starts_at ||
    order?.starts_at ||
    order?.provisioned_at;

  const ends =
    order?.service_ends_at ||
    order?.ends_at ||
    order?.expires_at;

  add("login_email", "Login", loginEmail);
  add("login_password", "Password", password);

  if (
    assignedEmail &&
    String(assignedEmail).toLowerCase() !== String(loginEmail).toLowerCase()
  ) {
    add("assigned_email", "Assigned email", assignedEmail);
  }

  add(
    "starts_at",
    "Starts",
    starts ? formatDate(starts) : ""
  );

  add(
    "ends_at",
    "Ends",
    ends ? formatDate(ends) : ""
  );

  add(
    "access_url",
    "Access link",
    order?.access_url ||
      order?.service_url ||
      order?.credentials?.access_url
  );

  add(
    "access_instructions",
    "Instructions",
    order?.access_instructions ||
      order?.fulfillment_instructions ||
      order?.credentials?.instructions
  );

  return fields;
}

function getOtpLink(order) {
  const orderId = order?.id || order?.orderId || "my order";
  const serviceEmail = getServiceEmail(order);
  const serviceName = order?.serviceName || order?.service_name || order?.service || "service";
  const serviceKey = String(order?.service_key || "").toLowerCase();
  const otpService = ["sms", "email_verification", "rental"].includes(serviceKey);
  const message = serviceKey === "social"
    ? `Hello BukzEx, please review delivery of ${serviceName}, order ${orderId}. Target: ${order.target_link || "not saved"}. Quantity: ${order.quantity || "awaiting confirmation"}.`
    : otpService
    ? `Hello BukzEx, please help me request the OTP for order ${orderId}${serviceEmail ? ` (service email: ${serviceEmail})` : ""}.`
    : `Hello BukzEx, I need help accessing or activating ${serviceName} for order ${orderId}${serviceEmail ? ` (account email: ${serviceEmail})` : ""}.`;
  return `https://wa.me/2349161791736?text=${encodeURIComponent(message)}`;
}

export default function CustomerOrders({ stackOnly = false }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [orderQuery, setOrderQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [visiblePasswords, setVisiblePasswords] = useState({});

  const [now, setNow] = useState(() => Date.now());
  const [visibleCount, setVisibleCount] = useState(12);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const scopedOrders = stackOnly ? orders.filter(isStackOrder) : orders;
  const lifecycle = (order) => stackStatus(order, isPaidOrder(order), now);
  const stackCounts = Object.fromEntries(["active", "expiring", "ended", "pending", "unknown"].map(key => [key, scopedOrders.filter(order => lifecycle(order).bucket === key).length]));
  const normalizedQuery = orderQuery.trim().toLowerCase();
  const filteredOrders = scopedOrders.filter((order) => {
    const statusClass = stackOnly ? lifecycle(order).bucket : getStatusClass(orderStatus(order));
    const searchable = [
      order.serviceName, order.service, order.id, order.orderId,
      orderStatus(order), order.payment_status, order.service_key, order.target_link, order.platform,
    ].filter(Boolean).join(" ").toLowerCase();

    return (activeFilter === "all" || statusClass === activeFilter)
      && searchable.includes(normalizedQuery);
  });
  const pendingCount = orders.filter((order) => getStatusClass(orderStatus(order)) === "pending").length;
  const completedCount = orders.filter((order) => getStatusClass(orderStatus(order)) === "success").length;
  const failedCount = orders.filter((order) => getStatusClass(orderStatus(order)) === "failed").length;

  const loadOrders = useCallback(async (manual = false) => {
    try {
      setError("");

      if (manual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      let result = await getCustomerOrders();

      let data = Array.isArray(result)
        ? result
        : result?.orders || result?.data || [];

      const waiting = (Array.isArray(data) ? data : []).filter((order) => {
        if (stackOnly && !isStackOrder(order)) return false;
        if (order?.provider !== "ShadexGoLtd") return false;
        const serviceKey = String(order?.service_key || "");
        const status = String(order?.status || "").toLowerCase();
        const terminal = ["failed", "rejected", "cancelled", "canceled", "refunded", "expired"].includes(status);
        if (terminal) return false;
        const activeWork = ["pending", "processing", "waiting", "allocating"].includes(status);
        const waitingForOtp = ["sms", "email_verification"].includes(serviceKey) && !order?.otp_code;
        const subscriptionStatus = String(order?.subscription_status || "").toLowerCase();
        const serviceEndValue = order?.service_ends_at || order?.ends_at || order?.expires_at;
        const serviceEndTime = serviceEndValue ? Date.parse(String(serviceEndValue)) : NaN;
        const subscriptionEnded = ["expired", "suspended", "cancelled", "canceled", "inactive"].includes(subscriptionStatus)
          || (Number.isFinite(serviceEndTime) && serviceEndTime <= Date.now());
        const missingDigitalAccount = serviceKey === "marketplace"
          && !subscriptionEnded
          && (order?.supplier_details_available !== true || !order?.service_email);

        // A marketplace order can be left marked completed locally even when
        // the ShadexGoLtd POST never produced/saved a supplier reference.
        // Refresh it through the saved idempotency key so the Worker can safely
        // submit/reconcile the supplier order without charging twice.
        if (!order?.supplier_order_id) {
          return true;
        }

        return activeWork || waitingForOtp || missingDigitalAccount || (serviceKey === "social" && socialDisplayStatus(order) !== "completed");
      });
      if (waiting.length) {
        const refreshResults = await Promise.allSettled(waiting.map((order) => refreshDigitalServiceOrder(order.id)));
        const rejectedRefreshes = refreshResults.filter((item) => item.status === "rejected");
        if (rejectedRefreshes.length) {
          const exactMessage = String(
            rejectedRefreshes[0]?.reason?.message ||
            rejectedRefreshes[0]?.reason ||
            ""
          ).trim();

          setError(purchaseErrorMessage(exactMessage, "We couldn't refresh some order updates. Your Purchases and wallet history are preserved. Please try again later."));
        }
        result = await getCustomerOrders();
        data = Array.isArray(result) ? result : result?.orders || result?.data || [];
      }

      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(friendlyErrorMessage(err, "We couldn’t load your purchases. Please try again."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [stackOnly]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleDelete(order) {
    const orderId = order?.id || order?.orderId;
    if (!orderId || !canDeleteOrder(order)) return;
    if (!window.confirm("Permanently delete this unpaid service request?")) return;
    try {
      setDeletingId(String(orderId));
      setError("");
      await deleteMyUnpaidOrder(orderId);
      setOrders((current) => current.filter((item) => String(item.id || item.orderId) !== String(orderId)));
    } catch (err) {
      setError(friendlyErrorMessage(err, "Unable to delete this unpaid request. Please try again."));
    } finally {
      setDeletingId("");
    }
  }

  return (
    <>
      <CustomerWorkspaceNav current={stackOnly ? "stack" : "orders"} />
      <main className={`customer-orders-page ${stackOnly ? "bx-stack-page" : ""}`}>
      <div className="customer-orders-header">
        <div>
          <Link
            to="/customer"
            className="customer-orders-back"
          >
            <ArrowLeft size={15} />
            Back to Dashboard
          </Link>

          <span className="customer-orders-eyebrow">{stackOnly ? "YOUR SUBSCRIPTIONS" : "ACCOUNT ACTIVITY"}</span>

          <h1>{stackOnly ? "My Stack" : "Purchases & orders"}</h1>

          <p>
            {stackOnly ? "Manage digital plans and number rentals, access details and expiry dates." : "Track payment, delivery and verification details for your purchases."}
          </p>
        </div>

        <div className="customer-orders-header-actions">
          <Link to={stackOnly ? "/customer/services/marketplace" : "/customer/services"} className="customer-orders-browse">
            <ShoppingBag size={15} /> {stackOnly ? "Browse plans" : "Browse services"}
          </Link>
          <button
            type="button"
            className="customer-orders-refresh"
            onClick={() => loadOrders(true)}
            disabled={refreshing}
          >
            <RefreshCw
              size={15}
              className={refreshing ? "customer-orders-spin" : ""}
            />
            Refresh status
          </button>
        </div>
      </div>

      <section className="customer-orders-tools" aria-label="Order overview and filters">
        <nav className="bx-order-tabs" aria-label="Purchase workspaces">
          <Link to="/customer/orders" aria-current={!stackOnly ? "page" : undefined}>All purchases</Link>
          <Link to="/customer/stack" aria-current={stackOnly ? "page" : undefined}>My Stack</Link>
        </nav>
        {stackOnly ? <div className="bx-stack-stats">{[["active","Active"],["expiring","Expiring ≤7 days"],["ended","Ended"],["pending","Pending"],["unknown","Expiry unknown"]].map(([key,label]) => <button type="button" key={key} aria-pressed={activeFilter === key} onClick={() => { setActiveFilter(key); setVisibleCount(12); }}><strong>{loading ? "—" : stackCounts[key]}</strong><small>{label}</small></button>)}</div> : <div className="customer-orders-stats">
          <div><small>TOTAL</small><strong>{orders.length}</strong></div>
          <div><small>PENDING</small><strong>{pendingCount}</strong></div>
          <div><small>COMPLETED</small><strong>{completedCount}</strong></div>
          <div><small>FAILED / REFUNDED</small><strong>{failedCount}</strong></div>
        </div>}
        <label className="customer-orders-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={orderQuery}
            onChange={(event) => { setOrderQuery(event.target.value); setVisibleCount(12); }}
            placeholder="Search service or order ID"
            aria-label="Search purchases"
          />
        </label>
        <div className="customer-orders-filters" aria-label="Filter orders">
          {(stackOnly ? [["all", "All"], ["active", "Active"], ["expiring", "Expiring"], ["ended", "Ended"], ["pending", "Pending"], ["unknown", "Expiry unknown"]] : [
            ["all", "All"],
            ["pending", "Pending"],
            ["success", "Completed"],
            ["failed", "Failed"],
          ]).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={activeFilter === value ? "active" : ""}
              aria-pressed={activeFilter === value}
              onClick={() => { setActiveFilter(value); setVisibleCount(12); }}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="customer-orders-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="customer-orders-loading">
          <LoaderCircle
            size={28}
            className="customer-orders-spin"
          />
          <p>Loading orders...</p>
        </div>
      ) : scopedOrders.length === 0 ? (
        <div className="customer-orders-empty">
          <div className="customer-orders-empty-icon">
            <ShoppingBag size={25} />
          </div>

            <h2>{stackOnly ? "Your subscription stack starts here" : "Your purchases start here"}</h2>

          <p>
            {stackOnly ? "Digital subscriptions and number rentals will appear here after purchase." : "Your completed and pending purchases will appear here."}
          </p>

          <Link
            to={stackOnly ? "/customer/services/marketplace" : "/customer/services"}
            className="customer-orders-shop"
          >
            Browse Services
          </Link>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="customer-orders-empty customer-orders-no-results">
          <div className="customer-orders-empty-icon"><Search size={24} /></div>
          <h2>No matching purchases</h2>
          <p>Try another service name, order reference or status filter.</p>
          <button type="button" className="customer-orders-clear" onClick={() => { setOrderQuery(""); setActiveFilter("all"); }}>Clear filters</button>
        </div>
      ) : (
        <div className="customer-orders-list">
          {filteredOrders.slice(0, visibleCount).map((order, index) => {
            const status = orderStatus(order);
            const serviceKey = String(order.service_key || "").toLowerCase();
            const info = isStackOrder(order) ? lifecycle(order) : null;
            const displayStatus = info ? info.label : status;
            const statusClass = info ? (["active", "expiring"].includes(info.bucket) ? "success" : info.bucket === "ended" ? "failed" : "pending") : getStatusClass(displayStatus);
            const orderKey = String(order.id || order.orderId || index);
            const accessFields = info?.access ? getCustomerAccessDetails(order) : [];

            return (
              <article
                className="customer-order-card"
                key={orderKey}
              >
                <div className="customer-order-icon">
                  <ServiceBrandMark name={order.serviceName || order.service || "Service"} fallbackIcon={ShoppingBag} size="small" />
                </div>

                <div className="customer-order-main">
                  <div className="customer-order-top">
                    <h2>
                      {order.serviceName ||
                        order.service ||
                        "Service Order"}
                    </h2>

                    <span
                      className={`customer-order-status ${statusClass}`}
                    >
                      {displayStatus}
                    </span>
                  </div>

                  {info && <div className="bx-stack-lifecycle">
                    <span>{Number.isFinite(info.end) ? `Ends ${formatDate(info.end)}` : "Expiry not supplied"}</span>
                    {info.access && info.days !== null && <strong>{formatRemaining(info.end, now)}</strong>}
                    {info.access && info.progress !== null && <div className="bx-stack-progress" role="progressbar" aria-label="Subscription period used" aria-valuenow={info.progress} aria-valuemin={0} aria-valuemax={100}><span style={{width: `${info.progress}%`}} /></div>}
                    {info.access && info.progress !== null && <small className="bx-stack-used">{info.progress}% of subscription period used</small>}
                  </div>}
                  <details className="bx-order-disclosure" onToggle={event => { if (!event.currentTarget.open) setVisiblePasswords(current => current[orderKey] ? {...current, [orderKey]: false} : current); }}>
                    <summary>{info?.access ? "Access details & receipt" : "Order details & actions"}</summary>
                  <div className="customer-order-details">
                    <span>
                      Order ID:{" "}
                      <strong>
                        {order.id ||
                          order.orderId ||
                          "—"}
                      </strong>
                    </span>

                    <span>
                      Amount:{" "}
                      <strong>
                        {formatAmount(order.amount)}
                      </strong>
                    </span>

                    <span>
                      Date:{" "}
                      <strong>
                        {formatDate(
                          order.createdAt ||
                            order.created_at ||
                            order.date
                        )}
                      </strong>
                    </span>
                  </div>

                  {info?.access && serviceKey === "marketplace" && (
                    <section
                      className="customer-order-access-card"
                      aria-label="Service access details"
                    >
                      <div className="customer-order-access-title">
                        <div>
                          <span>ACCESS DETAILS</span>
                          <h3>Your service account</h3>
                        </div>
                      </div>

                      {accessFields.length > 0 ? (
                        <div className="customer-order-access-grid">
                          {accessFields.map((field) => (
                            <div
                              className={`customer-order-access-item ${
                                field.key === "access_instructions" ? "wide" : ""
                              }`}
                              key={field.key}
                            >
                              <small>{field.label}</small>

                              {field.key === "login_password" ? (
                                <>
                                  <div className="customer-order-access-value">
                                    <strong>
                                      {visiblePasswords[orderKey]
                                        ? field.value
                                        : "••••••••"}
                                    </strong>
                                  </div>

                                  <div className="customer-order-access-actions">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setVisiblePasswords((current) => ({
                                          ...current,
                                          [orderKey]: !current[orderKey],
                                        }))
                                      }
                                    >
                                      {visiblePasswords[orderKey] ? (
                                        <EyeOff size={16} />
                                      ) : (
                                        <Eye size={16} />
                                      )}
                                      {visiblePasswords[orderKey] ? "Hide" : "Show"}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigator.clipboard?.writeText(field.value)
                                      }
                                    >
                                      Copy
                                    </button>
                                  </div>
                                </>
                              ) : field.key === "access_url" &&
                                isHttpUrl(field.value) ? (
                                <a
                                  className="customer-order-access-open"
                                  href={field.value}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Open service
                                  <ExternalLink size={15} />
                                </a>
                              ) : (
                                <>
                                  <strong
                                    className={
                                      field.key === "access_instructions"
                                        ? "multiline"
                                        : ""
                                    }
                                  >
                                    {field.value}
                                  </strong>

                                  {[
                                    "login_email",
                                    "assigned_email",
                                  ].includes(field.key) && (
                                    <button
                                      type="button"
                                      className="customer-order-copy"
                                      onClick={() =>
                                        navigator.clipboard?.writeText(field.value)
                                      }
                                    >
                                      Copy
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="customer-order-access-pending">
                          Your access details are being prepared. Tap Refresh status
                          to check again.
                        </p>
                      )}
                    </section>
                  )}

                  {serviceKey === "social" && <section className="social-order-progress" aria-label="Social boost delivery">
                    <h3>{displayStatus === "completed" ? "Delivery confirmed" : "Boost delivery"}</h3>
                    <p>{displayStatus === "completed" ? "The supplier confirmed completion. Check the target below." : displayStatus === "refunded" ? "This order was refunded. Check your wallet transaction history." : displayStatus === "partial" ? "The supplier reports partial delivery. Contact support to review the remaining quantity." : "Payment acceptance is separate from delivery. Tap Refresh status to check supplier progress."}</p>
                    <dl>
                      <div><dt>Platform</dt><dd>{order.platform || "Social media"}</dd></div>
                      <div><dt>Quantity ordered</dt><dd>{order.quantity ? Number(order.quantity).toLocaleString() : "Awaiting supplier details"}</dd></div>
                      <div><dt>Starting count</dt><dd>{order.start_count ?? "Not reported yet"}</dd></div>
                      <div><dt>Remaining</dt><dd>{order.remains ?? "Not reported yet"}</dd></div>
                    </dl>
                    <strong>Target profile / post</strong>
                    {order.target_link && !socialTargetError(order.target_link) ? <a href={order.target_link} target="_blank" rel="noopener noreferrer">{order.target_link} <ExternalLink size={14} /></a> : <p>No target saved. Contact support with this order ID before placing another order.</p>}
                    {order.delivery_checked_at && <small>Last supplier check: {formatDate(order.delivery_checked_at)}</small>}
                    <a href={getOtpLink(order)} target="_blank" rel="noopener noreferrer" className="customer-order-otp-link"><MessageCircle size={16} /> Get delivery help</a>
                  </section>}
                  {isPaidOrder(order) && (!info || info.access) ? (
                    ["marketplace", "social"].includes(serviceKey) ? null :
                    order.service_key === "email_verification" ? (
                      <div className="customer-order-fulfillment">
                        {order.email_address && <div><small>VERIFICATION EMAIL</small><strong>{order.email_address}</strong></div>}
                        {order.domain_name && <div><small>EMAIL TYPE</small><strong>{order.domain_name}</strong></div>}
                        {order.otp_code && <div><small>VERIFICATION CODE</small><strong>{order.otp_code}</strong></div>}
                        {order.expires_at && <div><small>EXPIRES</small><strong>{formatDate(order.expires_at)}</strong></div>}
                        {!order.otp_code && <p>Waiting for the verification code. Tap Refresh to check again.</p>}
                      </div>
                    ) : (
                      <div className="customer-order-fulfillment">
                        {getServiceEmail(order) && <div><small>SERVICE / LOGIN EMAIL</small><strong>{getServiceEmail(order)}</strong></div>}
                        {order.otp_code && <div><small>VERIFICATION CODE</small><strong>{order.otp_code}</strong></div>}
                        {order.phone_number && <div><small>PHONE NUMBER</small><strong>{order.phone_number}</strong></div>}
                        <a href={getOtpLink(order)} target="_blank" rel="noreferrer" className="customer-order-otp-link">
                          <MessageCircle size={16} />
                          {["sms", "email_verification", "rental"].includes(String(order.service_key || "").toLowerCase())
                            ? "Request OTP via WhatsApp"
                            : "Get activation help"}
                        </a>
                      </div>
                    )
                  ) : serviceKey !== "social" && (
                    <p className="customer-order-locked-details">{info?.bucket === "ended" ? "This subscription is ended or inactive. Access details are hidden." : "Service details appear after payment is confirmed and the order is fulfilled."}</p>
                  )}
                  {canIssueReceipt(order) && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
                      <button type="button" className="customer-order-otp-link"
                        onClick={() => printReceipt(order)}>
                        Print / Save receipt as PDF
                      </button>
                      <a className="customer-order-otp-link"
                        href={`https://wa.me/?text=${encodeURIComponent(receiptText(order))}`}
                        target="_blank" rel="noopener noreferrer">
                        <MessageCircle size={16} /> Share receipt via WhatsApp
                      </a>
                    </div>
                  )}
                  {canDeleteOrder(order) && (
                    <button
                      type="button"
                      className="customer-order-delete"
                      onClick={() => handleDelete(order)}
                      disabled={deletingId === String(order.id || order.orderId)}
                    >
                      <Trash2 size={15} />
                      {deletingId === String(order.id || order.orderId) ? "Deleting…" : "Delete unpaid request"}
                    </button>
                  )}
                  </details>
                  {info && <div className="bx-stack-actions">
                    <Link to={`/customer/services/${serviceKey}`}>Browse {serviceKey === "rental" ? "rentals" : "plans"}</Link>
                    <a href={getOtpLink({...order, login_email: undefined, service_email: undefined, serviceEmail: undefined, fulfillment: undefined, credentials: undefined, email_address: undefined})} target="_blank" rel="noopener noreferrer">Get support</a>
                  </div>}
                </div>
              </article>
            );
          })}
          {filteredOrders.length > visibleCount && <button type="button" className="bx-more" onClick={() => setVisibleCount(count => count + 12)}>Show more ({filteredOrders.length - visibleCount} remaining)</button>}
        </div>
      )}
      <WhatsAppSupport />
      </main>
    </>
  );
}
