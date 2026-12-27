// src/agent/format.ts
// Deterministic text the app itself writes (not the model), so the preview and the order
// confirmation are always shown, always accurate, and always end with a clear question.

import type { OrderResult, PreviewResult } from "@/services/orders";

export function formatPreview(p: PreviewResult, notes: string[] = []): string {
  const lines = p.items.map((i) => `- ${i.quantity} × ${i.name} (₹${i.unit_price} each): ₹${i.line_total}`);
  const warn = [...p.warnings, ...notes].map((w) => `⚠ ${w}`);
  return [
    `**Order preview from ${p.restaurant.name}**`,
    ...lines,
    `**Total: ₹${p.total}** · about ${p.eta_minutes} min · delivering to ${p.address}`,
    ...warn,
    p.requires_extra_confirmation
      ? "This order is above ₹2000, so I will ask you to confirm twice. Reply **yes** if this looks right, or tell me what to change."
      : "Reply **yes** to place this order, or tell me what to change.",
  ].join("\n");
}

export function formatOrder(o: OrderResult): string {
  return [
    `✅ **Order placed** from ${o.restaurant.name} (id \`${o.order_id}\`)`,
    `Status: ${o.status} · total ₹${o.total} · about ${o.eta_minutes} min · to ${o.address}`,
    "You can ask me to track or cancel it any time.",
  ].join("\n");
}

export function highValueAsk(total: number): string {
  return `⚠ This order is ₹${total}, above ₹2000. To be safe I need a second confirmation. Reply **yes** once more to place it, or tell me what to change.`;
}
