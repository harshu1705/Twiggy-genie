"use client";
import type { CSSProperties } from "react";
import { Money } from "./Money";
import { PotIcon } from "./icons";
import type { CartView } from "./types";

export function CartPanel({ cart }: { cart: CartView | null }) {
  const empty = !cart || cart.items.length === 0;
  return (
    <section className="tg-cart" aria-label="Your cart">
      <h2>Your tab</h2>
      {empty ? (
        <div className="tg-cart-empty">
          <PotIcon size={54} />
          <p>Nothing on the tab yet.</p>
          <small>Tell Genie what you are craving.</small>
        </div>
      ) : (
        <>
          <p className="tg-cart-rest">{cart.restaurant?.name}</p>
          <ul>
            {cart.items.map((i, idx) => (
              <li key={i.dish_id} style={{ animationDelay: `${idx * 60}ms` }} className={i.safe_for_you ? "" : "unsafe"}>
                <span className="q">{i.quantity}×</span>
                <span className="n">{i.name}{!i.safe_for_you && <em> · not safe for you</em>}</span>
                <span className="dots" aria-hidden="true" />
                <span className="p">₹{i.line_total}</span>
              </li>
            ))}
          </ul>
          <div className="tg-cart-sum"><span>Subtotal</span><Money value={cart.subtotal} /></div>
          {cart.eta_minutes !== null && <p className="tg-cart-eta">about {cart.eta_minutes} min</p>}
          {cart.warnings.map((w, i) => <p key={i} className="tg-note">{w}</p>)}
        </>
      )}
      {cart && (cart.exclusions.length > 0 || cart.max_total !== null) && (
        <div className="tg-stickers" aria-label="Remembered this conversation">
          {cart.exclusions.map((e, i) => <span key={e} style={{ "--r": `${(i % 2 ? 1 : -1) * (1.5 + i)}deg` } as CSSProperties}>no {e.replace("_", " ")}</span>)}
          {cart.max_total !== null && <span style={{ "--r": "-2deg" } as CSSProperties}>max ₹{cart.max_total}</span>}
        </div>
      )}
    </section>
  );
}
