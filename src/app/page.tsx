"use client";
// Genie: the chat, the kitchen tickets, the tab (cart) and the live order tracker.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentEvent } from "@/agent/runtime";
import { CartPanel } from "@/components/CartPanel";
import { CartIcon, DietMark, MicIcon, SendIcon, ShieldIcon, XIcon } from "@/components/icons";
import { Login } from "@/components/Login";
import { Logo } from "@/components/Logo";
import { OrderTracker } from "@/components/OrderTracker";
import { ReceiptCard } from "@/components/ReceiptCard";
import { Rich } from "@/components/Rich";
import { splitPreview } from "@/components/splitPreview";
import { Tickets } from "@/components/Tickets";
import type { CartView, Msg, Order, PreviewData, Session } from "@/components/types";
import { readSse } from "@/lib/sse";

const STORE = "twiggy-genie-session-v2";
const VERBS = ["Checking your allergens…", "Asking the kitchen…", "Weighing up the spice…", "Finding the fastest rider…", "Reading the menu…", "Plating up…"];
const CHIPS = ["Suggest something for right now", "Spicy veg dish under ₹300 in 30 minutes", "Something light and mild", "What is in my cart?"];

const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

function Thinking() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % VERBS.length), 1700); return () => clearInterval(t); }, []);
  return <span className="tg-thinking"><span className="dots"><i /><i /><i /></span><span key={i} className="verb">{VERBS[i]}</span></span>;
}

interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; start(): void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [notice, setNotice] = useState("");
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const agentState = useRef<unknown>(null);
  const nextId = useRef(1);
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const s = safeGet(STORE);
    if (s) { try { setSession(JSON.parse(s)); } catch { /* ignore a corrupt value */ } }
  }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, orders]);

  const auth = useMemo(() => ({ Authorization: `Bearer ${session?.token ?? ""}` }), [session]);
  const refreshCart = useCallback(async () => {
    if (!session) return;
    try {
      const res = await fetch("/api/cart", { headers: auth });
      if (res.status === 401) { safeSet(STORE, null); setSession(null); return; }
      if (res.ok) setCart(await res.json());
    } catch { /* offline: keep the last cart */ }
  }, [session, auth]);
  useEffect(() => { refreshCart(); }, [refreshCart]);

  function say(text: string) {
    if (!speak || typeof speechSynthesis === "undefined") return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*`_#⚠✅₹]/g, " ").replace(/\n+/g, ". "));
    u.lang = "en-IN";
    speechSynthesis.speak(u);
  }

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || busy || !session) return;
    setInput(""); setNotice(""); setBusy(true); setDrawer(false);
    const userMsg: Msg = { id: nextId.current++, role: "user", text: clean, trace: [] };
    const botMsg: Msg = { id: nextId.current++, role: "assistant", text: "", trace: [] };
    const history = [...msgs, userMsg];
    setMsgs([...history, botMsg]);
    const patch = (fn: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === botMsg.id ? fn(m) : m)));
    let spoken = "";
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json", ...auth },
        body: JSON.stringify({ messages: history.map(({ role, text }) => ({ role, text })), state: agentState.current }),
      });
      if (!res.ok) { const j = await res.json().catch(() => null); throw new Error(j?.error?.message ?? `Error ${res.status}`); }
      await readSse(res, (raw) => {
        const e = raw as AgentEvent;
        if (e.type === "text") { spoken += e.delta; patch((m) => ({ ...m, text: m.text + e.delta })); }
        else if (e.type === "tool_call") patch((m) => ({ ...m, trace: [...m.trace, { id: e.id, name: e.name, args: e.args }] }));
        else if (e.type === "tool_result") patch((m) => ({ ...m, trace: m.trace.map((t) => (t.id === e.id && t.name === e.name ? { ...t, ok: e.ok, summary: e.summary } : t)) }));
        else if (e.type === "preview") patch((m) => ({ ...m, preview: e.preview as unknown as PreviewData, notes: e.notes }));
        else if (e.type === "cart") refreshCart();
        else if (e.type === "order") setOrders((o) => [e.order as unknown as Order, ...o]);
        else if (e.type === "state") agentState.current = e.state;
        else if (e.type === "error") setNotice(e.message);
      });
    } catch (e) {
      patch((m) => ({ ...m, text: m.text || "Sorry, I could not reach the server. Please try again." }));
      setNotice(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false); refreshCart(); if (spoken) say(spoken);
    }
  }

  function listen() {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Rec = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Rec) { setNotice("Voice input needs a browser with speech recognition, such as Chrome."); return; }
    const r = new Rec();
    r.lang = "en-IN"; r.interimResults = false;
    r.onresult = (ev) => { const t = ev.results[0][0].transcript; setInput(t); send(t); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setNotice("I could not hear that. Please try again."); };
    setListening(true); r.start();
  }

  function logout() {
    safeSet(STORE, null); setSession(null); setMsgs([]); setCart(null); setOrders([]); setNotice("");
    agentState.current = null; nextId.current = 1;
  }

  if (!session) return <Login onSession={(s) => { safeSet(STORE, JSON.stringify(s)); setSession(s); }} />;

  const lastPreviewId = [...msgs].reverse().find((m) => m.preview)?.id;
  const cartCount = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const profile = session.profile;

  return (
    <div className="tg-app">
      <header className="tg-top">
        <Logo size={38} />
        <div className="tg-shield" title="Genie checks every dish against this profile">
          <ShieldIcon size={18} />
          {profile ? (
            <span><DietMark diet={profile.diet} size={14} /> {profile.diet === "nonveg" ? "non-veg" : profile.diet}{profile.allergens.length > 0 && <> · no {profile.allergens.map((a) => a.replace("_", " ")).join(", ")}</>} · {profile.city}</span>
          ) : <span>Profile protections on</span>}
        </div>
        <div className="tg-top-actions">
          <label className="tg-switch"><input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} /><i /><span>Read aloud</span></label>
          <button className="tg-link" onClick={logout}>Switch user</button>
        </div>
      </header>

      <main className="tg-main">
        <section className="tg-chat" aria-label="Chat with Genie">
          <div className="tg-scroll" aria-live="polite">
            {msgs.length === 0 && (
              <div className="tg-welcome">
                <h2>What are you in the mood for?</h2>
                <p>Say it the way you would to a friend. Genie handles the searching, the checking and the ordering.</p>
                <div className="tg-chips">{CHIPS.map((c, i) => <button key={c} style={{ animationDelay: `${i * 90}ms` }} onClick={() => send(c)}>{c}</button>)}</div>
              </div>
            )}
            {msgs.map((m, idx) => {
              const isLast = idx === msgs.length - 1;
              const split = m.role === "assistant" && m.preview ? splitPreview(m.text) : null;
              return (
                <article key={m.id} className={`tg-msg ${m.role}`}>
                  {m.role === "assistant" && m.trace.length > 0 && <Tickets trace={m.trace} live={busy && isLast} />}
                  {m.role === "user" ? (
                    <div className="tg-bubble"><Rich text={m.text} /></div>
                  ) : m.text === "" && !m.preview ? (
                    busy && isLast ? <div className="tg-bubble"><Thinking /></div> : null
                  ) : (
                    <>
                      {(split ? split.before : m.text) && <div className="tg-bubble"><Rich text={split ? split.before : m.text} /></div>}
                      {m.preview && (
                        <ReceiptCard preview={m.preview} notes={m.notes ?? []} disabled={busy || m.id !== lastPreviewId}
                          onYes={() => send("yes")} onChange={() => {
                            setNotice("Tell Genie what you'd like to change, for example: make it two or choose something milder.");
                            inputRef.current?.focus();
                          }} />
                      )}
                      {split && split.after && <div className="tg-bubble"><Rich text={split.after} /></div>}
                    </>
                  )}
                </article>
              );
            })}
            <div ref={bottom} />
          </div>

          {notice && <p role="status" className="tg-notice"><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice("")}><XIcon size={14} /></button></p>}

          <form className="tg-compose" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <button type="button" onClick={listen} aria-label="Speak your order" className={`tg-icon-btn ${listening ? "listening" : ""}`}><MicIcon /></button>
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} aria-label="Message Genie" placeholder="e.g. veg biryani under ₹300, no peanuts" />
            <button className="tg-send" disabled={busy || !input.trim()} aria-label="Send"><SendIcon /></button>
          </form>
        </section>

        <aside className={`tg-side ${drawer ? "open" : ""}`} aria-label="Cart and orders">
          <button className="tg-drawer-close" onClick={() => setDrawer(false)} aria-label="Close"><XIcon /></button>
          <CartPanel cart={cart} />
          {orders.map((o) => (
            <OrderTracker key={o.order_id} order={o} token={session.token} onChange={(n) => setOrders((all) => all.map((x) => (x.order_id === n.order_id ? n : x)))} />
          ))}
        </aside>
      </main>

      <button className="tg-fab" onClick={() => setDrawer(true)} aria-label={`Open cart, ${cartCount} items`}>
        <CartIcon /><span key={cartCount} className="count">{cartCount}</span>
      </button>
      {drawer && <button className="tg-scrim" aria-label="Close cart" onClick={() => setDrawer(false)} />}
    </div>
  );
}
