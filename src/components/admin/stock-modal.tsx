"use client";
import React, { useState } from "react";
import { api } from "../api";

type ColourRow = {
  id?: string | null;
  colour: string;
  colour_hex: string;
  quantity: number;
  reserved: number;
  image_path: string;
  sort_order: number;
};

export function StockModal({
  productId,
  productName,
  currentStock = 0,
  products = [],
  onClose,
  onSaved,
}: {
  productId?: string;
  productName?: string;
  currentStock?: number;
  products?: { id: string; name: string; sku: string; stock_on_hand: number; description?: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selectedProductId, setSelectedProductId] = useState(
    productId || products[0]?.id || "",
  );
  React.useEffect(() => {
    if (!productId && !selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [productId, selectedProductId, products]);
  const [adjustmentType, setAdjustmentType] = useState<
    "stock_in" | "stock_out" | "adjustment" | "transfer" | "damaged" | "returned"
  >("stock_in");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [quantityInput, setQuantityInput] = useState("1");
  const quantity = Math.max(0, Math.floor(Number(quantityInput) || 0));
  const [reason, setReason] = useState("Inward goods from weaver workshop");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [colours, setColours] = useState<ColourRow[]>([]);
  const [reduceSource, setReduceSource] = useState<string>("auto");

  React.useEffect(() => {
    let active = true;
    if (!selectedProductId) {
      setColours([]);
      return;
    }
    fetch(`/api/admin/colours?product_id=${encodeURIComponent(selectedProductId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        const list = Array.isArray(d.colours) ? (d.colours as ColourRow[]) : [];
        setColours(list);
        setReduceSource("auto");
      })
      .catch(() => {
        if (active) setColours([]);
      });
    return () => {
      active = false;
    };
  }, [selectedProductId]);

  const selectedProd = products.find((p) => p.id === selectedProductId);
  const [description, setDescription] = useState(selectedProd?.description || "");
  React.useEffect(() => setDescription(products.find((p) => p.id === selectedProductId)?.description || ""), [selectedProductId, products]);
  const stockBase = selectedProd ? selectedProd.stock_on_hand : currentStock;
  const totalColoured = colours.reduce((sum, c) => sum + Number(c.quantity || 0), 0);
  const undefinedQty = Math.max(0, stockBase - totalColoured);

  // Compute delta based on direction / adjustment type
  const isNegative =
    adjustmentType === "stock_out" ||
    adjustmentType === "damaged" ||
    adjustmentType === "transfer" ||
    (adjustmentType === "adjustment" && direction === "out");
  const delta = isNegative ? -Math.abs(quantity) : Math.abs(quantity);
  const newStock = Math.max(0, stockBase + delta);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!selectedProductId) {
      setError("Please select a product.");
      return;
    }
    if (quantity <= 0) {
      setError("Quantity must be greater than zero.");
      return;
    }
    if (stockBase + delta < 0) {
      setError("Stock cannot be negative without special administrator authorization.");
      return;
    }

    setSaving(true);
    try {
      const qtyToReduce = Math.abs(delta);
      const needsColourUpdate =
        isNegative &&
        colours.length > 0 &&
        (reduceSource !== "undefined" && (reduceSource !== "auto" || undefinedQty < qtyToReduce));

      if (needsColourUpdate) {
        let nextRows = colours.map((c) => ({
          id: c.id || null,
          colour: c.colour,
          colour_hex: c.colour_hex || "",
          quantity: Number(c.quantity || 0),
          image_path: c.image_path || "",
          sort_order: Number(c.sort_order || 0),
        }));

        if (reduceSource === "auto") {
          let rem = Math.max(0, qtyToReduce - undefinedQty);
          nextRows = nextRows.map((row, idx) => {
            if (rem <= 0) return row;
            const avail = Math.max(0, row.quantity - Number(colours[idx]?.reserved || 0));
            const take = Math.min(avail, rem);
            rem -= take;
            return { ...row, quantity: row.quantity - take };
          });
          if (rem > 0) {
            setError("Not enough unreserved pieces across colours to reduce that quantity.");
            setSaving(false);
            return;
          }
        } else {
          const idx = colours.findIndex((c) => (c.id || c.colour) === reduceSource);
          if (idx < 0) {
            setError("Please select a valid colour to reduce stock from.");
            setSaving(false);
            return;
          }
          const avail = Math.max(0, Number(colours[idx].quantity || 0) - Number(colours[idx].reserved || 0));
          if (qtyToReduce > avail) {
            setError(`Only ${avail} unreserved piece(s) available in ${colours[idx].colour}.`);
            setSaving(false);
            return;
          }
          nextRows[idx] = { ...nextRows[idx], quantity: nextRows[idx].quantity - qtyToReduce };
        }

        await api("/api/admin/colours", {
          product_id: selectedProductId,
          rows: nextRows,
          total: stockBase + delta,
          reason: `${adjustmentType.toUpperCase()}: ${reason}`,
        });
      } else {
        await api("/api/admin/inventory", {
          product_id: selectedProductId,
          delta,
          reason: `${adjustmentType.toUpperCase()}: ${reason}`,
          notes,
          adjustment_type: adjustmentType,
        });
      }
      // Keep the saree's description up to date while adding stock (saved only when changed).
      const original = (selectedProd?.description || "").trim();
      if (description.trim() !== original) {
        if (description.trim().length < 15) {
          setError("Stock saved. Description not saved: write at least a short sentence (15+ letters).");
          return;
        }
        await api("/api/admin/store-setup", { product_id: selectedProductId, description: description.trim() });
      }

      onSaved();
    } catch (err) {
      setError((err as Error).message || "Stock adjustment failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="luxury-modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="luxury-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-eyebrow">✦ STOCK MANAGEMENT</span>
            <h2 className="modal-title">Inventory Stock Operation</h2>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {error && <div className="modal-error-banner" role="alert">{error}</div>}

        <form onSubmit={handleSubmit} className="modal-form-body">
          {products.length > 0 && !productId ? (
            <label className="input-group">
              <span>Select Saree / Product *</span>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                required
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) &middot; In Stock: {p.stock_on_hand}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="selected-product-box">
              <span className="box-label">Target Product</span>
              <span className="box-val">
                {productName || selectedProd?.name || (!productId ? "Loading saree list..." : "Selected Saree")}
              </span>
            </div>
          )}

          <div className="stock-preview-grid">
            <div className="stock-calc-card">
              <span className="calc-label">Current Stock</span>
              <span className="calc-value">{stockBase} pcs</span>
            </div>
            <div className="stock-calc-card delta">
              <span className="calc-label">Delta ({isNegative ? "-" : "+"})</span>
              <span className={`calc-value ${isNegative ? "negative" : "positive"}`}>
                {delta > 0 ? `+${delta}` : delta} pcs
              </span>
            </div>
            <div className="stock-calc-card result">
              <span className="calc-label">New Balance</span>
              <span className="calc-value">{newStock} pcs</span>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                setDirection("in");
                if (adjustmentType === "stock_out" || adjustmentType === "transfer" || adjustmentType === "damaged") {
                  setAdjustmentType("stock_in");
                  setReason("Inward goods from weaver workshop");
                }
              }}
              aria-pressed={!isNegative}
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                border: !isNegative ? "1.5px solid #15803D" : "1px solid #E2D5C5",
                background: !isNegative ? "#ECFDF5" : "#FAF5EE",
                color: !isNegative ? "#166534" : "#6B4F47",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              + Add Stock
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection("out");
                if (adjustmentType === "stock_in" || adjustmentType === "returned") {
                  setAdjustmentType("stock_out");
                  setReason("Manual stock reduction / floor dispense");
                }
              }}
              aria-pressed={isNegative}
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                border: isNegative ? "1.5px solid #991B1B" : "1px solid #E2D5C5",
                background: isNegative ? "#FEF2F2" : "#FAF5EE",
                color: isNegative ? "#991B1B" : "#6B4F47",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              − Reduce Stock
            </button>
          </div>

          <label className="input-group">
            <span>Operation Type</span>
            <select
              value={adjustmentType}
              onChange={(e) => {
                const val = e.target.value as any;
                setAdjustmentType(val);
                if (val === "stock_in") {
                  setDirection("in");
                  setReason("Inward goods from weaver workshop");
                }
                if (val === "stock_out") {
                  setDirection("out");
                  setReason("Manual stock reduction / floor dispense");
                }
                if (val === "damaged") {
                  setDirection("out");
                  setReason("Defective fabric / zari damage quarantine");
                }
                if (val === "returned") {
                  setDirection("in");
                  setReason("Customer return verification accepted");
                }
                if (val === "transfer") {
                  setDirection("out");
                  setReason("Showroom branch stock transfer");
                }
                if (val === "adjustment") {
                  setReason("Quarterly physical audit discrepancy");
                }
              }}
            >
              <option value="stock_in">Stock In (+ Inward Receiving)</option>
              <option value="stock_out">Stock Out (- Floor Dispense)</option>
              <option value="adjustment">Manual Adjustment (+ / - Audit Reconciliation)</option>
              <option value="transfer">Stock Transfer (- Showroom Transfer)</option>
              <option value="damaged">Damaged Stock (- Damaged Goods Write-off)</option>
              <option value="returned">Returned Stock (+ Customer Return Restock)</option>
            </select>
          </label>

          {isNegative && colours.length > 0 && (
            <label className="input-group">
              <span>Reduce From Colour / Stock Split</span>
              <select
                value={reduceSource}
                onChange={(e) => setReduceSource(e.target.value)}
              >
                <option value="auto">
                  Auto (Undefined first{undefinedQty > 0 ? `: ${undefinedQty} pcs` : ""}, then colours)
                </option>
                {undefinedQty > 0 && (
                  <option value="undefined">
                    Undefined / Unassigned ({undefinedQty} pcs available)
                  </option>
                )}
                {colours.map((c) => {
                  const key = c.id || c.colour;
                  const avail = Math.max(0, Number(c.quantity || 0) - Number(c.reserved || 0));
                  return (
                    <option key={key} value={key} disabled={avail <= 0}>
                      {c.colour} ({avail} pcs available{Number(c.reserved || 0) > 0 ? `, ${c.reserved} reserved` : ""})
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          <label className="input-group">
            <span>Quantity (Pieces) *</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              required
              value={quantityInput}
              placeholder="1"
              onChange={(e) => {
                const clean = e.target.value.replace(/[^0-9]/g, "");
                if (clean === "") {
                  setQuantityInput("");
                } else {
                  setQuantityInput(String(Math.min(10000, Number(clean))));
                }
              }}
              onBlur={() => {
                if (!quantityInput || Number(quantityInput) < 1) {
                  setQuantityInput("1");
                }
              }}
            />
          </label>

          <label className="input-group">
            <span>Primary Reason *</span>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Received shipment invoice #1042"
            />
          </label>

          <label className="input-group">
            <span>Saree Description (shown to customers)</span>
            <textarea
              rows={2}
              value={description}
              maxLength={2000}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Kanchipuram pure silk saree with korvai border and rich zari pallu."
            />
          </label>

          <label className="input-group">
            <span>Internal Audit Notes (Optional)</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional invoice reference, batch number, or condition notes..."
            />
          </label>

          <div className="modal-actions-footer">
            <button type="button" className="button outline-btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="button gold-btn" disabled={saving}>
              {saving ? "Posting Ledger Transaction..." : "Commit Stock Adjustment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
