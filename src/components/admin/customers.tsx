"use client";

import React, { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useShop } from "../shop-context";

type CustomerRow = {
  id: string;
  customer_code: string;
  display_name: string;
  email: string;
  phone: string;
  created_at: string;
  suspended: boolean;
  email_confirmed: boolean;
  orders_count: number;
  welcome_email_status: "sent" | "failed" | "pending" | "not_sent";
  welcome_email_sent_at: string | null;
  welcome_email_error: string;
};

function emailBadge(status: CustomerRow["welcome_email_status"]) {
  if (status === "sent") {
    return {
      label: "✓ Sent",
      style: {
        background: "#ECFDF5",
        color: "#065F46",
        border: "1px solid #A7F3D0",
      },
    };
  }
  if (status === "failed") {
    return {
      label: "✕ Failed",
      style: {
        background: "#FEF2F2",
        color: "#991B1B",
        border: "1px solid #FECACA",
      },
    };
  }
  if (status === "pending") {
    return {
      label: "⋯ Pending",
      style: {
        background: "#FFFBEB",
        color: "#92400E",
        border: "1px solid #FDE68A",
      },
    };
  }
  return {
    label: "○ Not Sent",
    style: {
      background: "#F3F4F6",
      color: "#4B5563",
      border: "1px solid #D1D5DB",
    },
  };
}

export function CustomerAccountsManager({
  initialSearch = "",
}: {
  initialSearch?: string;
}) {
  const { notice } = useShop();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<"all" | "sent" | "failed" | "not_sent">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [idemKey, setIdemKey] = useState(() =>
    typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()),
  );
  const [formFeedback, setFormFeedback] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  async function loadCustomers() {
    setLoading(true);
    try {
      const res = await api<{ rows: CustomerRow[] }>("/api/admin/customers");
      setCustomers(Array.isArray(res.rows) ? res.rows : []);
    } catch (err) {
      notice((err as Error).message || "Could not load customer accounts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCustomers();
  }, []);

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setFormFeedback(null);
    try {
      const res = await api<{
        customer?: CustomerRow;
        email_status?: string;
        email_error?: string;
        message?: string;
      }>("/api/admin/customers", {
        action: "create",
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        idempotency_key: idemKey,
      });

      const okStatus = res.email_status === "sent";
      setFormFeedback({
        type: okStatus ? "ok" : "warn",
        text: res.message || "Customer account created.",
      });
      notice(res.message || "Customer account created.");
      setName("");
      setEmail("");
      setPhone("");
      setIdemKey(typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
      await loadCustomers();
    } catch (err) {
      const msg = (err as Error).message || "Could not create customer account.";
      setFormFeedback({ type: "err", text: msg });
      notice(msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleResend(customer: CustomerRow) {
    if (resendingId) return;
    setResendingId(customer.id);
    try {
      const res = await api<{ ok?: boolean; message?: string }>("/api/admin/customers", {
        action: "resend",
        customer_id: customer.id,
      });
      notice(res.message || "Resend processed.");
      await loadCustomers();
    } catch (err) {
      notice((err as Error).message || "Could not resend welcome email.");
    } finally {
      setResendingId(null);
    }
  }

  const stats = useMemo(() => {
    const sent = customers.filter((c) => c.welcome_email_status === "sent").length;
    const failed = customers.filter((c) => c.welcome_email_status === "failed").length;
    return { total: customers.length, sent, failed };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== "all" && c.welcome_email_status !== statusFilter) return false;
      if (!q) return true;
      return `${c.customer_code} ${c.display_name} ${c.email} ${c.phone}`.toLowerCase().includes(q);
    });
  }, [customers, search, statusFilter]);

  return (
    <div className="ms-stack">
      <div className="ms-kpis">
        <div className="ms-kpi">
          <span>Total customers</span>
          <strong>{stats.total}</strong>
          <small>Registered storefront accounts</small>
        </div>
        <div className="ms-kpi">
          <span>Welcome emails sent</span>
          <strong>{stats.sent}</strong>
          <small>Delivered to inbox</small>
        </div>
        <div className="ms-kpi ms-kpi-accent">
          <span>Failed emails</span>
          <strong>{stats.failed}</strong>
          <small>Available for one-click resend</small>
        </div>
      </div>

      {formOpen && (
        <section className="ms-card ms-builder">
          <div className="ms-card-head">
            <div>
              <h2>Create Customer Account</h2>
              <p>
                Generates a unique Customer ID automatically and emails a welcome confirmation with a secure one-time password setup link. Passwords are never stored or emailed.
              </p>
            </div>
            <button
              type="button"
              className="ms-btn ms-btn-ghost ms-btn-sm"
              onClick={() => {
                setFormOpen(false);
                setFormFeedback(null);
              }}
            >
              Cancel
            </button>
          </div>

          {formFeedback && (
            <div
              role="status"
              style={{
                padding: "10px 14px",
                borderRadius: 8,
                marginBottom: 14,
                fontSize: 13,
                background:
                  formFeedback.type === "ok"
                    ? "#ECFDF5"
                    : formFeedback.type === "warn"
                      ? "#FFFBEB"
                      : "#FEF2F2",
                border: `1px solid ${
                  formFeedback.type === "ok"
                    ? "#A7F3D0"
                    : formFeedback.type === "warn"
                      ? "#FDE68A"
                      : "#FECACA"
                }`,
                color:
                  formFeedback.type === "ok"
                    ? "#065F46"
                    : formFeedback.type === "warn"
                      ? "#92400E"
                      : "#991B1B",
              }}
            >
              {formFeedback.text}
            </div>
          )}

          <form onSubmit={handleCreateCustomer}>
            <div className="ms-row-3">
              <label className="ms-field">
                <span>Customer Name *</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ananya Krishnan"
                />
              </label>
              <label className="ms-field">
                <span>Registered Email Address *</span>
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                />
              </label>
              <label className="ms-field">
                <span>Mobile Number (Optional)</span>
                <input
                  type="tel"
                  maxLength={25}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
              <button
                type="button"
                className="ms-btn ms-btn-ghost"
                disabled={creating}
                onClick={() => {
                  setFormOpen(false);
                  setFormFeedback(null);
                }}
              >
                Close
              </button>
              <button type="submit" className="ms-btn ms-btn-primary" disabled={creating}>
                {creating ? "Creating & Sending Email…" : "Create Customer & Send Welcome Email"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="ms-card">
        <div className="ms-card-head" style={{ gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2>Customer Directory &amp; Email Status</h2>
            <p>Track unique Customer IDs, account creation dates, and welcome email delivery status.</p>
          </div>
          <div className="ms-head-tools" style={{ flexWrap: "wrap", gap: 8 }}>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Customer ID, name, email, or phone…"
              style={{ minWidth: 240, height: 38 }}
            />
            <div className="ms-seg" role="tablist">
              {(["all", "sent", "failed", "not_sent"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === f}
                  className={statusFilter === f ? "on" : ""}
                  onClick={() => setStatusFilter(f)}
                >
                  {f === "all"
                    ? "All"
                    : f === "sent"
                      ? "Sent"
                      : f === "failed"
                        ? "Failed"
                        : "Not Sent"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ms-btn ms-btn-ghost ms-btn-sm"
              onClick={() => void loadCustomers()}
              disabled={loading}
            >
              ↻ Refresh
            </button>
            {!formOpen && (
              <button
                type="button"
                className="ms-btn ms-btn-primary"
                onClick={() => {
                  setFormFeedback(null);
                  setIdemKey(typeof crypto !== "undefined" ? crypto.randomUUID() : String(Date.now()));
                  setFormOpen(true);
                }}
              >
                + New Customer
              </button>
            )}
          </div>
        </div>

        <div className="table-responsive-wrapper">
          <table className="luxury-table">
            <thead>
              <tr>
                <th>Customer ID</th>
                <th>Customer</th>
                <th>Email Address</th>
                <th>Account Created</th>
                <th>Welcome Email</th>
                <th>Email Sent At</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="table-empty-cell">
                    Loading customer accounts…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-empty-cell">
                    No customer accounts match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const badge = emailBadge(c.welcome_email_status);
                  const isResending = resendingId === c.id;
                  return (
                    <tr key={c.id}>
                      <td>
                        <code
                          style={{
                            background: "#FDF7F0",
                            padding: "3px 8px",
                            borderRadius: 6,
                            color: "#800020",
                            fontWeight: 700,
                            fontSize: 12,
                            border: "1px solid #EAD5C0",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.customer_code}
                        </code>
                      </td>
                      <td>
                        <strong style={{ color: "#1F2937" }}>
                          {c.display_name || c.email.split("@")[0] || "Customer"}
                        </strong>
                        {c.phone && (
                          <small style={{ display: "block", color: "#6B7280", fontSize: 11.5 }}>
                            {c.phone}
                          </small>
                        )}
                      </td>
                      <td>
                        <span style={{ fontSize: 13 }}>{c.email}</span>
                      </td>
                      <td style={{ whiteSpace: "nowrap", fontSize: 12.5 }}>
                        {c.created_at
                          ? new Date(c.created_at).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "—"}
                      </td>
                      <td>
                        <span
                          title={c.welcome_email_error || undefined}
                          style={{
                            display: "inline-block",
                            padding: "3px 10px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            ...badge.style,
                          }}
                        >
                          {badge.label}
                        </span>
                        {c.welcome_email_status === "failed" && c.welcome_email_error && (
                          <small
                            style={{
                              display: "block",
                              color: "#B91C1C",
                              fontSize: 11,
                              marginTop: 3,
                              maxWidth: 220,
                            }}
                          >
                            {c.welcome_email_error}
                          </small>
                        )}
                      </td>
                      <td style={{ whiteSpace: "nowrap", fontSize: 12.5 }}>
                        {c.welcome_email_sent_at
                          ? new Date(c.welcome_email_sent_at).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "—"}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {c.welcome_email_status === "failed" ||
                        c.welcome_email_status === "not_sent" ||
                        c.welcome_email_status === "pending" ? (
                          <button
                            type="button"
                            className="ms-btn ms-btn-primary ms-btn-sm"
                            disabled={Boolean(resendingId)}
                            onClick={() => void handleResend(c)}
                          >
                            {isResending ? "Sending…" : "Resend Email"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ms-btn ms-btn-ghost ms-btn-sm"
                            disabled={Boolean(resendingId)}
                            onClick={() => void handleResend(c)}
                            title="Resend welcome & password setup email"
                          >
                            {isResending ? "Sending…" : "Resend"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
