"use client";
import { Money } from "./Money";
import { ClockIcon } from "./icons";
import type { PreviewData } from "./types";

/** The order preview, drawn as a till receipt, with one-tap answers. */
export function ReceiptCard({ preview, notes, onYes, onChange, disabled }: { preview: PreviewData; notes: string[]; onYes: () => void; onChange: () => void; disabled: boolean }) {
  return (
    <section className="tg-receipt" aria-label="Order preview">
      <header>
        <span className="tg-receipt-kicker">Order preview</span>
        <h3>{preview.restaurant.name}</h3>
      </header>
      <ul>
        {preview.items.map((i) => (
          <li key={i.dish_id}>
            <span className="q">{i.quantity}×</span>
            <span className="n">{i.name}</span>
            <span className="dots" aria-hidden="true" />
            <span className="p">₹{i.line_total}</span>
          </li>
        ))}
      </ul>
      <div className="tg-receipt-total"><span>Total</span><Money value={preview.total} /></div>
      <p className="tg-receipt-meta"><ClockIcon size={14} /> about {preview.eta_minutes} min · to {preview.address}</p>
      {[...preview.warnings, ...notes].map((w, i) => <p key={i} className="tg-note">{w}</p>)}
      {preview.requires_extra_confirmation && <p className="tg-note strong">Above ₹2000: I will ask you to confirm twice.</p>}
      <footer>
        <button className="tg-btn primary" onClick={onYes} disabled={disabled}>Yes, place it</button>
        <button className="tg-btn ghost" onClick={onChange} disabled={disabled}>Change something</button>
      </footer>
    </section>
  );
}
