export interface Trace { id: string; name: string; args: Record<string, unknown>; ok?: boolean; summary?: string }

export interface PreviewData {
  confirmation_id: string;
  restaurant: { id: string; name: string };
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }>;
  total: number; eta_minutes: number; address: string;
  over_budget: boolean; requires_extra_confirmation: boolean; warnings: string[];
}

export interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  trace: Trace[];
  preview?: PreviewData | null;
  notes?: string[];
}

export interface CartView {
  restaurant: { id: string; name: string } | null;
  items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; safe_for_you: boolean }>;
  subtotal: number; eta_minutes: number | null; warnings: string[]; exclusions: string[]; max_total: number | null;
}

export interface Order {
  order_id: string; status: string; restaurant: { name: string }; total: number;
  eta_minutes: number; eta_remaining_minutes: number; address: string;
  timeline: Array<{ status: string; at: string }>;
}

export interface Profile { diet: string; allergens: string[]; city: string }
export interface Session { token: string; label: string; profile: Profile | null }
