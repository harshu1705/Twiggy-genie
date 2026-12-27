"use client";
import { useState } from "react";
import type { CSSProperties } from "react";
import { DietMark } from "./icons";
import { Logo } from "./Logo";
import type { Session } from "./types";

const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
const ALLERGENS: Array<[string, string]> = [["peanut", "Peanut"], ["tree_nut", "Tree nut"], ["dairy", "Dairy"], ["gluten", "Gluten"], ["soy", "Soy"], ["egg", "Egg"], ["shellfish", "Shellfish"]];
const DIETS: Array<[string, string]> = [["veg", "Vegetarian"], ["jain", "Jain"], ["eggetarian", "Eggetarian"], ["nonveg", "Non-veg"]];
const FLOATERS = ["🌶️", "🍅", "🥭", "🍋", "🫓", "🥥", "🧄", "🍛"];

export function Login({ onSession }: { onSession: (s: Session) => void }) {
  const [mode, setMode] = useState<"test" | "login" | "signup">("test");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState("500");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const budgetAmount = Number(budget);
    if (mode !== "login" && (!Number.isInteger(budgetAmount) || budgetAmount < 1 || budgetAmount > 100000)) {
      setErr("Enter a whole-number budget between ₹1 and ₹100,000.");
      return;
    }

    setBusy(true); setErr("");
    try {
      const url = mode === "test" ? "/api/eval/token" : mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body = mode === "test" ? { diet, allergens, city, budget: budgetAmount } : mode === "login" ? { email, password } : { email, password, diet, allergens, city, budget: budgetAmount };
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Something went wrong");
      const profile = mode === "login" ? (json.user ? { diet: json.user.diet, allergens: json.user.allergens, city: json.user.city } : null) : { diet, allergens, city };
      onSession({ token: json.token, label: mode === "test" ? "Test guest" : email, profile });
    } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  }

  const toggle = (a: string) => setAllergens((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]));

  return (
    <main className="tg-login">
      <div className="tg-floaters" aria-hidden="true">
        {FLOATERS.map((f, i) => <span key={f} style={{ "--x": `${8 + ((i * 37) % 84)}%`, "--d": `${14 + (i % 4) * 4}s`, "--delay": `${-i * 2.3}s`, "--s": `${1.1 + (i % 3) * 0.35}rem` } as CSSProperties}>{f}</span>)}
      </div>

      <section className="tg-hero">
        <Logo size={64} />
        <p className="tg-hero-kicker">GOOD FOOD, WITH YOUR RULES BUILT IN</p>
        <h1>Hungry?<br /><span>Just say it.</span></h1>
        <p>Chat with Genie and it finds, checks and orders your food. It reads every dish against your diet and allergies, and it never places an order without your yes.</p>
        <ul className="tg-promises">
          <li><b>Allergy-safe</b> every dish is checked, every time</li>
          <li><b>You decide</b> a clear preview, then your yes</li>
          <li><b>Works anywhere</b> the same menu works inside Claude, ChatGPT and Gemini</li>
        </ul>
      </section>

      <section className="tg-slip" aria-label="Start ordering">
        <div className="tg-slip-heading">
          <p className="tg-slip-kicker">FIRST, THE IMPORTANT BITS</p>
          <h2>Make it yours</h2>
          <p>Tell Genie what works for you. You can change this anytime.</p>
        </div>
        <div className="tg-slip-tabs" role="tablist">
          {([["test", "Try it now"], ["login", "Log in"], ["signup", "Sign up"]] as const).map(([m, l]) => (
            <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{l}</button>
          ))}
        </div>

        {mode !== "test" && (
          <div className="tg-fields">
            <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></label>
            <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="at least 8 characters" /></label>
          </div>
        )}

        {mode !== "login" && (
          <>
            <fieldset className="tg-diets">
              <legend>How do you eat?</legend>
              {DIETS.map(([v, l]) => (
                <label key={v} className={diet === v ? "on" : ""}>
                  <input type="radio" name="diet" checked={diet === v} onChange={() => setDiet(v)} />
                  <DietMark diet={v} /> {l}
                </label>
              ))}
            </fieldset>
            <fieldset className="tg-allergens">
              <legend>Anything Genie must avoid?</legend>
              {ALLERGENS.map(([v, l]) => (
                <label key={v} className={allergens.includes(v) ? "on" : ""}>
                  <input type="checkbox" checked={allergens.includes(v)} onChange={() => toggle(v)} />{l}
                </label>
              ))}
            </fieldset>
            <div className="tg-row">
              <label>City<select value={city} onChange={(e) => setCity(e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label>Budget<span className="tg-rupee"><b>₹</b><input type="number" min={1} max={100000} step={1} required value={budget} onChange={(e) => setBudget(e.target.value)} /></span></label>
            </div>
          </>
        )}

        {err && <p role="alert" className="tg-note strong">{err}</p>}
        <button className="tg-btn primary big" onClick={submit} disabled={busy}>{busy ? "One moment…" : mode === "test" ? "Start ordering" : mode === "login" ? "Log in" : "Create account"}</button>
        <p className="tg-fine">{mode === "test" ? "No sign-up. We make a throwaway profile with the choices above." : "Your password is stored only as a salted hash."}</p>
      </section>
    </main>
  );
}
