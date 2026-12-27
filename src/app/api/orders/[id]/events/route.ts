// GET /api/orders/:id/events : live order tracking pushed as Server-Sent Events [G3].
// Streams a message whenever the status changes, and closes when the order is finished.
import { commerceDeps, requireUser, route } from "@/lib/http";
import { trackOrder } from "@/services/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  route(async (r) => {
    const user = await requireUser(r);
    const id = (await ctx.params).id;
    const deps = commerceDeps();
    const first = await trackOrder(deps, user, id); // 404s before streaming starts if the order is not theirs
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let last = "";
        let snapshot = first;
        const started = Date.now();
        const send = (o: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
        try {
          while (Date.now() - started < 55_000 && !r.signal.aborted) {
            const key = `${snapshot.status}|${snapshot.eta_remaining_minutes}`;
            if (key !== last) { send({ type: "status", order: snapshot }); last = key; }
            if (snapshot.status === "DELIVERED" || snapshot.status === "CANCELLED") break;
            await new Promise((res) => setTimeout(res, 2000));
            snapshot = await trackOrder(deps, user, id);
          }
        } catch (e) {
          send({ type: "error", message: e instanceof Error ? e.message : "stream failed" });
        } finally {
          send({ type: "end" });
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive" } });
  })(req);
