import {
  Bitcoin,
  Layers3,
  ShoppingBag,
  LogOut,
  WalletCards,
  ArrowRight,
  ArrowLeft,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Plus,
  Smartphone,
  Receipt,
  Store,
  MessageSquareCode,
  Mail,
  TrendingUp,
} from "lucide-react";

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  getWalletBalance,
  getOrders,
  createDeposit,
  getDepositStatus,
} from "../services/api";
import { getSession, logoutUser } from "../services/auth";
import WhatsAppSupport from "../components/WhatsAppSupport";
import CustomerWorkspaceNav from "../components/CustomerWorkspaceNav";


const serviceLinks = [
  { id: "vtu", name: "Airtime & data", detail: "Stay connected", icon: Smartphone, tone: "blue" },
  { id: "bills", name: "Bills", detail: "Electricity & TV", icon: Receipt, tone: "gold" },
  { id: "marketplace", name: "Digital plans", detail: "Streaming & more", icon: Store, tone: "violet" },
  { id: "sms", name: "Virtual numbers", detail: "SMS & verification", icon: MessageSquareCode, tone: "mint" },
  { id: "email_verification", name: "Email verification", detail: "Temporary email & OTP", icon: Mail, tone: "cyan" },
  { id: "social", name: "Social boost", detail: "Grow your reach", icon: TrendingUp, tone: "coral" },
];

function formatAmount(value) {
  return `₦${Number(value || 0).toLocaleString()}`;
}

function getStatusIcon(status) {
  const value = String(status || "").toLowerCase();

  if (
    value.includes("complete") ||
    value.includes("success")
  ) {
    return <CheckCircle2 size={15} />;
  }

  if (
    value.includes("fail") ||
    value.includes("cancel")
  ) {
    return <AlertCircle size={15} />;
  }

  return <Clock3 size={15} />;
}

function getStatusClass(status) {
  const value = String(status || "pending").toLowerCase();

  if (
    value.includes("complete") ||
    value.includes("success")
  ) {
    return "success";
  }

  if (
    value.includes("fail") ||
    value.includes("cancel")
  ) {
    return "failed";
  }

  return "pending";
}

export default function Customer() {
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [funding, setFunding] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositReference, setDepositReference] = useState("");
  const [depositId, setDepositId] = useState("");
  const [depositStatus, setDepositStatus] = useState("");
  const [depositMessage, setDepositMessage] = useState("");
  const [topUpOpen, setTopUpOpen] = useState(false);

  useEffect(() => {
    getSession().then(setSession).catch((err) => {
      setError(err?.message || "Unable to load your account.");
    });

    async function loadDashboard() {
      try {
        setError("");

        const [walletResult, ordersResult] =
          await Promise.all([
            getWalletBalance(),
            getOrders(),
          ]);

        setWalletBalance(
          Number(
            walletResult?.balance ??
              walletResult?.walletBalance ??
              0
          )
        );

        const orderData = Array.isArray(ordersResult)
          ? ordersResult
          : ordersResult?.orders ||
            ordersResult?.data ||
            [];

        setOrders(
          Array.isArray(orderData)
            ? orderData.slice(0, 5)
            : []
        );
      } catch (err) {
        setError(
          err?.message ||
            "Some dashboard information could not be loaded."
        );
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, []);

  useEffect(() => {
    if (!depositId || depositStatus !== "pending") return undefined;
    let active = true;
    const checkDeposit = async () => {
      try {
        const result = await getDepositStatus(depositId);
        if (!active) return;
        if (result.status === "confirmed") {
          setDepositStatus("confirmed");
          setDepositMessage("Your deposit was reviewed and your wallet has been credited.");
          const wallet = await getWalletBalance();
          if (active) setWalletBalance(Number(wallet.balance || 0));
        } else if (result.status === "rejected") {
          setDepositStatus("rejected");
          setDepositMessage("The deposit could not be confirmed. Please contact support.");
        }
      } catch {
        // Keep the request pending while the network is unavailable.
      }
    };
    checkDeposit();
    const timer = setInterval(checkDeposit, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [depositId, depositStatus]);

  async function handleDepositSubmit(event) {
    event.preventDefault();

    setError("");
    setDepositMessage("");

    const amount = Number(depositAmount);

    if (!amount || amount <= 0) {
      setError("Enter the amount you transferred.");
      return;
    }

    if (!depositReference.trim()) {
      setError("Enter your transfer reference.");
      return;
    }

    try {
      setFunding(true);

      const result = await createDeposit(
        depositReference.trim(),
        amount
      );

      setDepositId(result.id);
      setDepositStatus("pending");
      setDepositMessage(
        "Deposit submitted. Waiting for confirmation."
      );
      setDepositAmount("");
      setDepositReference("");
    } catch (err) {
      setError(
        err?.message ||
          "Unable to submit the deposit."
      );
    } finally {
      setFunding(false);
    }
  }

  async function handleLogout() {
    await logoutUser();
    navigate("/login", { replace: true });
  }

  const firstName = session?.firstName || "Customer";

  return (
    <div className="customer-page">
      <CustomerWorkspaceNav current="home" name={firstName} onLogout={handleLogout} />

      <main className="customer-content">

        {!topUpOpen && (
          <section className="bx-home-hero">
            <div>
              <span className="bx-home-kicker"><i /> BUKZEX WORKSPACE</span>
              <h1>Hello, {firstName}. <em>Your digital workspace.</em></h1>
              <p>Your balance, your services and your latest purchases. Right where you need them.</p>
              <div className="bx-home-actions">
                <Link to="/customer/services">Explore services <ArrowRight size={15} /></Link>
                <Link to="/customer/orders">View purchases <ShoppingBag size={15} /></Link>
              </div>
            </div>
          </section>
        )}

          {topUpOpen ? (
            <>
              <button
                type="button"
                className="customer-topup-back"
                onClick={() => setTopUpOpen(false)}
              >
                <ArrowLeft size={17} /> Back to dashboard
              </button>

              <section id="fund-wallet" className="customer-funding-section customer-topup-page">
                <div className="customer-section-heading">
                  <div>
                    <span className="customer-topup-eyebrow">WALLET FUNDING</span>
                    <h1>Top up your wallet</h1>
                    <p>Transfer funds using the details below, then submit your transfer reference.</p>
                  </div>
                </div>

                <div className="customer-funding-account">
                  <div><small>BANK</small><strong>OPay</strong></div>
                  <div><small>ACCOUNT NUMBER</small><strong>6402493498</strong></div>
                  <div><small>ACCOUNT NAME</small><strong>MATTHEW CHUKWUEBUKA AGU</strong></div>
                </div>

                <form className="customer-funding-form" onSubmit={handleDepositSubmit}>
                  <div>
                    <label htmlFor="deposit-amount">Transfer Amount</label>
                    <input id="deposit-amount" type="number" min="1" value={depositAmount} onChange={(event) => setDepositAmount(event.target.value)} placeholder="Enter amount" disabled={Boolean(depositId)} />
                  </div>
                  <div>
                    <label htmlFor="deposit-reference">Transfer Reference</label>
                    <input id="deposit-reference" type="text" value={depositReference} onChange={(event) => setDepositReference(event.target.value)} placeholder="Enter transfer reference" disabled={Boolean(depositId)} />
                  </div>
                  {!depositId && <button type="submit" disabled={funding} className="customer-funding-submit">{funding ? "Submitting..." : "Submit Deposit"}</button>}
                </form>

                {depositStatus === "pending" && <div className="customer-funding-status pending"><Clock3 size={18} /><div><strong>Deposit Pending</strong><p>Your transfer has been submitted and is waiting for confirmation.</p></div><span>Awaiting administrator review</span></div>}
                {depositStatus === "confirmed" && <div className="customer-funding-status confirmed"><CheckCircle2 size={18} /><div><strong>Deposit Confirmed</strong><p>{depositMessage}</p></div></div>}
                {depositStatus === "rejected" && <div className="customer-funding-status pending" role="status"><AlertCircle size={18} /><div><strong>Deposit Not Confirmed</strong><p>{depositMessage}</p></div></div>}
                {error && <div className="customer-funding-error"><AlertCircle size={17} /><span>{error}</span></div>}
                {!depositStatus && !error && <div className="customer-funding-note">Deposits remain pending until an administrator verifies the transfer and confirms it.</div>}
              </section>
            </>
          ) : (
          <>

          {error && (
            <div className="customer-dashboard-error">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          <section className="customer-dashboard-grid">

            <div className="customer-dashboard-card wallet-card">
              <div className="customer-wallet-card-top">
                <div className="customer-wallet-brand">
                  <span className="customer-wallet-chip" aria-hidden="true" />
                  <span>BUKZEX WALLET</span>
                </div>
                <WalletCards size={22} aria-hidden="true" />
              </div>

              <div className="customer-wallet-balance-label">AVAILABLE BALANCE</div>
              <strong className="customer-wallet-balance">
                {loading
                  ? "Loading..."
                  : formatAmount(walletBalance)}
              </strong>

              <div className="customer-wallet-card-bottom">
                <Link to="/customer/orders">Purchases</Link>
                <button
                  type="button"
                  onClick={() => {
                    setDepositStatus("");
                    setDepositMessage("");
                    setError("");
                    setTopUpOpen(true);
                  }}
                >
                  Top up wallet <Plus size={15} />
                </button>
              </div>
            </div>

            <div className="customer-dashboard-card customer-shortcut-card">
              <div className="customer-dashboard-card-top">
                <div className="customer-dashboard-card-icon">
                  <ShoppingBag size={19} />
                </div>

                <span>RECENT ORDERS</span>
              </div>

              <strong>{loading ? "—" : orders.length}</strong>

              <Link to="/customer/orders">
                View Orders
                <ArrowRight size={14} />
              </Link>
            </div>

            <div className="customer-dashboard-card customer-shortcut-card">
              <div className="customer-dashboard-card-top">
                <div className="customer-dashboard-card-icon">
                  <Layers3 size={19} />
                </div>

                <span>YOUR SERVICES</span>
              </div>

              <strong className="customer-stack-value">My Stack</strong>

              <Link to="/customer/stack">
                Manage subscriptions
                <ArrowRight size={14} />
              </Link>
            </div>

          </section>



          <Link to="/customer/crypto" className="customer-crypto-promo">
            <span className="customer-crypto-promo-icon"><Bitcoin size={23} /></span>
            <span className="customer-crypto-promo-copy">
              <strong>Crypto wallet</strong>
              <small>Deposit supported crypto and request a bank withdrawal.</small>
            </span>
            <span className="customer-crypto-promo-action">Open wallet <ArrowRight size={16} /></span>
          </Link>

          <section className="customer-service-preview">
            <div className="customer-section-heading">
              <div><span className="customer-section-kicker">QUICK ACCESS</span><h2>Make your next move</h2><p>Choose a service to see live options and prices.</p></div>
              <Link to="/customer/services" className="customer-view-all">View all services <ArrowRight size={16} /></Link>
            </div>
            <div className="customer-service-preview-grid">
              {serviceLinks.map((service) => { const Icon = service.icon; return <Link to={`/customer/services/${service.id}`} key={service.id} className={`customer-service-preview-card tone-${service.tone}`}><span className="customer-preview-icon"><Icon size={21} /></span><span className="customer-preview-copy"><strong>{service.name}</strong><small>{service.detail}</small></span><ArrowRight className="customer-preview-arrow" size={17} /></Link>; })}
            </div>
          </section>
          <section className="bx-recent-orders">
            <div className="customer-section-heading"><div><span className="customer-section-kicker">YOUR LATEST ACTIVITY</span><h2>Recent activity</h2></div><Link to="/customer/orders" className="customer-view-all">All purchases <ArrowRight size={16} /></Link></div>
            {loading ? <p role="status">Loading your recent purchases…</p> : orders.length ? <div className="bx-recent-list">{orders.map((order, index) => <Link to="/customer/orders" className="bx-recent-row" key={order.id || index}><span className="bx-recent-icon"><ShoppingBag size={19} /></span><div><strong>{order.serviceName || order.service_name || order.service || "Digital service"}</strong><small>{order.createdAt || order.created_at ? new Date(order.createdAt || order.created_at).toLocaleDateString("en-NG", {day:"numeric",month:"short",year:"numeric"}) : "View purchase details"}</small></div><span className={`bx-order-status ${getStatusClass(order.status)}`}>{getStatusIcon(order.status)}{order.status || "Pending"}</span><strong>{formatAmount(order.amount)}</strong><ArrowRight size={16} /></Link>)}</div> : <div className="bx-recent-empty"><ShoppingBag size={26}/><div><strong>Your first purchase starts here.</strong><p>Once you’ve chosen a service, you can follow its progress here.</p></div><Link to="/customer/services" className="bx-text-link">Explore services <ArrowRight size={16}/></Link></div>}
          </section>
          </>
          )}

        </main>
        <footer className="customer-footer"><span>BUKZEX</span><small>Your digital world, made simpler.</small><button type="button" onClick={handleLogout}><LogOut size={15} /> Sign out</button></footer>
        <WhatsAppSupport />
    </div>
  );
}
