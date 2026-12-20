import { cors, json, stripe, userFrom, customerFor, safeReturn } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await userFrom(req);
    const { returnUrl } = await req.json().catch(() => ({}));
    const portal = await stripe.billingPortal.sessions.create({ customer: await customerFor(user), return_url: safeReturn(returnUrl) });
    return json({ url: portal.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
