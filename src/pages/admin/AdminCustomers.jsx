import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Users,
  UserRound,
  Mail,
  Phone,
  Eye,
  X,
  ShieldCheck,
  WalletCards,
  LoaderCircle,
} from "lucide-react";

import { getRegisteredUsers } from "../../services/auth";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import AdminPagination from "../../components/admin/AdminPagination";
import { creditCustomerWallet, debitCustomerWallet } from "../../services/api";


function formatDate(value) {
  if (!value) return "Registration date unavailable";
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime())
    ? "Registration date unavailable"
    : date.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
}

function dateMillis(value) {
  const date = typeof value?.toDate === "function" ? value.toDate() : new Date(value || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function formatWalletBalance(value, currency = "NGN") {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

export default function AdminCustomers() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedCustomer, setSelectedCustomer] =
    useState(null);
  const [customerWallet, setCustomerWallet] = useState(null);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [allCustomers, setAllCustomers] = useState([]);
  const [error, setError] = useState("");
  const [walletAction, setWalletAction] = useState("credit");
  const [creditAmount, setCreditAmount] = useState("");
  const [creditReason, setCreditReason] = useState("");
  const [creditKey, setCreditKey] = useState("");
  const [crediting, setCrediting] = useState(false);
  const [creditError, setCreditError] = useState("");
  const [creditNotice, setCreditNotice] = useState("");

  useEffect(() => {
    getRegisteredUsers()
      .then((users) => setAllCustomers(users.filter((user) => user.role !== "admin")))
      .catch((err) => setError(err.message || "Unable to load customers."));
  }, []);

  async function openCustomer(customer) {
    setCreditAmount("");
    setCreditReason("");
    setCreditKey("");
    setCreditError("");
    setCreditNotice("");
    setDetailsError("");
    setCustomerWallet(null);
    setCustomerOrders([]);
    setWalletAction("credit");
    setSelectedCustomer(customer);
    setDetailsLoading(true);

    try {
      const [walletSnapshot, orderSnapshot] = await Promise.all([
        getDoc(doc(db, "wallets", customer.id)),
        getDocs(query(collection(db, "orders"), where("user_id", "==", customer.id))),
      ]);
      setCustomerWallet(walletSnapshot.exists() ? walletSnapshot.data() : null);
      const recentOrders = orderSnapshot.docs
        .map((orderDoc) => ({ id: orderDoc.id, ...orderDoc.data() }))
        .sort((left, right) => dateMillis(right.created_at) - dateMillis(left.created_at))
        .slice(0, 5);
      setCustomerOrders(recentOrders);
    } catch (err) {
      setDetailsError(err?.message || "Customer wallet and order history could not be loaded.");
    } finally {
      setDetailsLoading(false);
    }
  }

  function closeCustomer() {
    if (creditKey && !creditNotice) {
      setCreditError("This wallet adjustment may have reached the server. Retry the same request first; its reference prevents a duplicate adjustment.");
      return;
    }
    setSelectedCustomer(null);
    setCustomerWallet(null);
    setCustomerOrders([]);
    setDetailsError("");
    setCreditAmount("");
    setCreditReason("");
    setCreditKey("");
    setCreditError("");
    setCreditNotice("");
  }

  async function handleWalletCredit(event) {
    event.preventDefault();
    if (!selectedCustomer?.id) {
      setCreditError("Customer account ID is missing.");
      return;
    }
    if (creditKey) {
      // Keep the same idempotency key and frozen form values after an
      // uncertain network response so retrying cannot double-credit.
    } else {
      const amount = Number(creditAmount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
        setCreditError("Enter an amount between ₦0.01 and ₦10,000,000.");
        return;
      }
      if (Math.round(amount * 100) < 1 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001) {
        setCreditError("Enter an amount with no more than two decimal places.");
        return;
      }
      if (creditReason.trim().length < 5) {
        setCreditError("Enter a reason of at least five characters for the audit record.");
        return;
      }
    }

    const amountMinor = Math.round(Number(creditAmount) * 100);
    const reason = creditReason.trim();
    const key = creditKey || globalThis.crypto.randomUUID();
    setCreditKey(key);
    setCrediting(true);
    setCreditError("");
    setCreditNotice("");
    try {
      const result = await (walletAction === "debit" ? debitCustomerWallet : creditCustomerWallet)(selectedCustomer.id, amountMinor, reason, key);
      setCustomerWallet((current) => ({
        ...(current || {}),
        balance: Number(result.balance || 0),
        currency: current?.currency || "NGN",
      }));
      setCreditNotice(`${walletAction === "debit" ? "Removed" : "Credited"} ₦${(Number(result.amount_minor || amountMinor) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. New wallet balance: ₦${Number(result.balance || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. ${result.duplicate ? "This was an idempotent retry; no duplicate adjustment was applied." : "The adjustment is recorded in the transaction ledger and admin audit log."}`);
      setCreditAmount("");
      setCreditReason("");
      setCreditKey("");
    } catch (err) {
      if ([400, 403, 404, 422].includes(Number(err?.status))) setCreditKey("");
      setCreditError(err?.message || "Wallet adjustment could not be confirmed. Retry the same request before starting another adjustment.");
    } finally {
      setCrediting(false);
    }
  }

  const customers = useMemo(() => {
    return allCustomers.filter((user) => {
      const value = search.toLowerCase().trim();

      if (!value) return true;

      return [
        user.firstName,
        user.lastName,
        user.email,
        user.phone,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(value);
    });
  }, [allCustomers, search]);

  const visibleCustomers = useMemo(
    () => customers.slice((page - 1) * pageSize, page * pageSize),
    [customers, page, pageSize],
  );

  return (
    <section className="admin-customers">
      <div className="admin-customers-header">
        <div>
          <span>CUSTOMER MANAGEMENT</span>
          <h2>Customers</h2>
          <p>
            Search customer accounts, credit wallets and review account details.
          </p>
        </div>

        <div className="admin-customers-count">
          <Users size={18} />
          <strong>{customers.length}</strong>
          <small>Customers</small>
        </div>
      </div>

      <div className="admin-customers-toolbar">
        <div className="admin-customers-search">
          <Search size={17} />

          <input
            type="search"
            placeholder="Search by name, email or phone..."
            value={search}
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
          />
        </div>
      </div>

      <div className="admin-customers-table-card">
        {error && <p role="alert">{error}</p>}
        {customers.length === 0 ? (
          <div className="admin-customers-empty">
            <div>
              <Users size={25} />
            </div>

            <h3>
              {search
                ? "No customers found"
                : "No customers yet"}
            </h3>

            <p>
              {search
                ? "Try a different search term."
                : "Customers created through the signup page will appear here."}
            </p>
          </div>
        ) : (
          <div className="admin-customers-table-wrap">
            <table className="admin-customers-table bx-responsive-records" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Customer</th>
                  <th scope="col" role="columnheader">Email</th>
                  <th scope="col" role="columnheader">Phone</th>
                  <th scope="col" role="columnheader">Role</th>
                  <th scope="col" role="columnheader">Status</th>
                  <th scope="col" role="columnheader"></th>
                </tr>
              </thead>

              <tbody role="rowgroup">
                {visibleCustomers.map((customer) => (
                  <tr role="row" key={customer.id}>
                    <td data-label="Customer" role="cell">
                      <div className="admin-customer-person">
                        <div className="admin-customer-avatar">
                          {customer.firstName
                            ?.charAt(0)
                            .toUpperCase() || "C"}
                        </div>

                        <div>
                          <strong>
                            {customer.firstName}{" "}
                            {customer.lastName}
                          </strong>

                          <small>
                            {formatDate(customer.createdAt)}
                          </small>
                        </div>
                      </div>
                    </td>

                    <td data-label="Email" role="cell">
                      <span className="admin-customer-contact">
                        <Mail size={13} />
                        {customer.email}
                      </span>
                    </td>

                    <td data-label="Phone" role="cell">
                      <span className="admin-customer-contact">
                        <Phone size={13} />
                        {customer.phone || "Not provided"}
                      </span>
                    </td>

                    <td data-label="Role" role="cell">
                      <span className="admin-customer-role">
                        <UserRound size={12} />
                        Customer
                      </span>
                    </td>

                    <td data-label="Status" role="cell">
                      <span className={`admin-customer-status ${String(customer.accountStatus || "active").toLowerCase()}`}>
                        {String(customer.accountStatus || "active").replaceAll("_", " ")}
                      </span>
                    </td>

                    <td data-label="Actions" role="cell">
                      <div className="admin-customer-actions">
                        <button
                          type="button"
                          className="admin-customer-credit"
                          onClick={() => openCustomer(customer)}
                        >
                          <WalletCards size={15} />
                          Credit wallet
                        </button>
                        <button
                          type="button"
                          className="admin-customer-view"
                          onClick={() => openCustomer(customer)}
                        >
                          <Eye size={15} />
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AdminPagination
        page={page}
        pageSize={pageSize}
        total={customers.length}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {selectedCustomer && (
        <div
          className="admin-customer-modal-overlay"
          onClick={closeCustomer}
        >
          <section
            className="admin-customer-modal"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="admin-customer-modal-header">
              <div>
                <span>CUSTOMER DETAILS</span>
                <h3>
                  {selectedCustomer.firstName}{" "}
                  {selectedCustomer.lastName}
                </h3>
              </div>

              <button
                type="button"
                onClick={closeCustomer}
                disabled={crediting}
                aria-label="Close customer details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="admin-customer-profile">
              <div className="admin-customer-large-avatar">
                {selectedCustomer.firstName
                  ?.charAt(0)
                  .toUpperCase() || "C"}
              </div>

              <div>
                <strong>
                  {selectedCustomer.firstName}{" "}
                  {selectedCustomer.lastName}
                </strong>

                <small>Customer account</small>
              </div>
            </div>

            <div className="admin-customer-details">
              <div>
                <span>Email</span>
                <strong>
                  {selectedCustomer.email}
                </strong>
              </div>

              <div>
                <span>Phone</span>
                <strong>
                  {selectedCustomer.phone ||
                    "Not provided"}
                </strong>
              </div>

              <div>
                <span>Role</span>
                <strong>Customer</strong>
              </div>

              <div>
                <span>Account status</span>
                <strong className={String(selectedCustomer.accountStatus || "active").toLowerCase() === "active" ? "active" : ""}>
                  {String(selectedCustomer.accountStatus || "active").replaceAll("_", " ")}
                </strong>
              </div>
            </div>

            <section className="admin-customer-wallet-summary">
              <div>
                <span>Available wallet balance</span>
                <strong>{detailsLoading ? "Loading…" : formatWalletBalance(customerWallet?.balance, customerWallet?.currency || "NGN")}</strong>
                <small>{customerWallet?.currency || "NGN"} wallet · current Firestore balance</small>
              </div>
              <div>
                <span>Customer since</span>
                <strong>{formatDate(selectedCustomer.createdAt)}</strong>
                <small>{customerOrders.length} recent order records loaded</small>
              </div>
            </section>

            <section className="admin-customer-order-history">
              <div className="admin-customer-order-heading">
                <div>
                  <strong>Recent order history</strong>
                  <small>Latest five orders associated with this customer</small>
                </div>
                <span>{customerOrders.length}</span>
              </div>
              {detailsLoading ? (
                <p className="admin-customer-history-empty">Loading customer activity…</p>
              ) : detailsError ? (
                <p className="admin-customer-history-error" role="alert">{detailsError}</p>
              ) : customerOrders.length ? (
                <div className="admin-customer-history-list">
                  {customerOrders.map((order) => (
                    <div key={order.id} className="admin-customer-history-row">
                      <div>
                        <strong>{order.service_name || order.service_key || "Service order"}</strong>
                        <small>{formatDate(order.created_at)} · {order.id}</small>
                      </div>
                      <div>
                        <strong>{formatWalletBalance(order.requested_amount, order.currency || "NGN")}</strong>
                        <small>{String(order.status || "pending").replaceAll("_", " ")}</small>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="admin-customer-history-empty">No service orders are recorded for this customer.</p>
              )}
            </section>

            <form className="admin-wallet-credit-form" onSubmit={handleWalletCredit}>
              <div className="admin-wallet-credit-heading">
                <span className="admin-wallet-credit-icon"><WalletCards size={18} /></span>
                <div><strong>Adjust customer wallet</strong><small>NGN wallet · audited administrator action</small></div>
              </div>
              <label htmlFor="admin-wallet-action">Wallet action</label>
              <select id="admin-wallet-action" value={walletAction} disabled={Boolean(creditKey) || crediting} onChange={(event) => { setWalletAction(event.target.value); setCreditError(""); setCreditNotice(""); }}>
                <option value="credit">Add money</option>
                <option value="debit">Remove money</option>
              </select>
              {walletAction === "debit" && <p>Remove funds from this customer’s available wallet balance. A reason is required and the action is recorded.</p>}
              <label htmlFor="admin-credit-amount">Amount (₦)</label>
              <input
                id="admin-credit-amount"
                type="number"
                min="0.01"
                max="10000000"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={creditAmount}
                disabled={Boolean(creditKey) || crediting}
                onChange={(event) => setCreditAmount(event.target.value)}
                required
              />
              <label htmlFor="admin-credit-reason">Reason / reference</label>
              <textarea
                id="admin-credit-reason"
                rows="2"
                maxLength="240"
                placeholder="e.g. Verified bank transfer reference"
                value={creditReason}
                disabled={Boolean(creditKey) || crediting}
                onChange={(event) => setCreditReason(event.target.value)}
                required
              />
              {creditKey && !creditNotice && <small className="admin-wallet-credit-retry-note">This attempt is locked to the same reference. Retry it to safely resolve an uncertain response.</small>}
              {creditError && <p className="admin-wallet-credit-message error" role="alert">{creditError}</p>}
              {creditNotice && <p className="admin-wallet-credit-message success" role="status">{creditNotice}</p>}
              <button type="submit" className="admin-wallet-credit-submit" disabled={crediting || !creditAmount || !creditReason.trim()}>
                {crediting ? <><LoaderCircle size={15} className="admin-wallet-credit-spinner" /> Applying adjustment…</> : creditKey ? "Retry same adjustment safely" : walletAction === "debit" ? "Remove money" : "Add money"}
              </button>
            </form>

            <div className="admin-customer-secure">
              <ShieldCheck size={16} />
              Wallet changes are server-validated, idempotent and audit-logged.
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
