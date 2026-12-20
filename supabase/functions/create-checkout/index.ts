import { cors, json, stripe, userFrom, customerFor, safeReturn, admin } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await userFrom(req);
    const { returnUrl } = await req.json().catch(() => ({}));
    const back = safeReturn(returnUrl);
    const { data: cur } = await admin().from("subscriptions").select("status").eq("user_id", user.id).maybeSingle();
    if (cur && ["active", "trialing", "past_due"].includes(cur.status)) throw new Error("Подписка уже оформлена — откройте «Управление подпиской»");
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: await customerFor(user),
      client_reference_id: user.id,
      line_items: [{ price: Deno.env.get("STRIPE_PRICE_ID")!, quantity: 1 }],
      allow_promotion_codes: true,
      subscription_data: { metadata: { user_id: user.id } },
      success_url: `${back}?checkout=success`,
      cancel_url: `${back}?checkout=cancel`,
    });
    return json({ url: session.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
