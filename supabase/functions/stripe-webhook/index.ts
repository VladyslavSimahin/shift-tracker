import Stripe from "npm:stripe@16";
import { admin, stripe } from "../_shared/common.ts";

// Деплой: supabase functions deploy stripe-webhook --no-verify-jwt  (подпись проверяем сами)
Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  if (!sig) return new Response("no signature", { status: 400 });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), sig, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, Stripe.createSubtleCryptoProvider());
  } catch (e) {
    return new Response(`bad signature: ${(e as Error).message}`, { status: 400 });
  }

  const db = admin();
  const save = async (sub: Stripe.Subscription) => {
    const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    let userId = sub.metadata?.user_id as string | undefined;
    if (!userId) {
      const { data } = await db.from("subscriptions").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
      userId = data?.user_id;
    }
    if (!userId) return;
    await db.from("subscriptions").upsert({
      user_id: userId,
      stripe_customer_id: customer,
      stripe_subscription_id: sub.id,
      source: "stripe",
      status: sub.status, // active | trialing | past_due | canceled | ...
      current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
      cancel_at_period_end: sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    });
  };

  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.mode === "subscription" && s.subscription) await save(await stripe.subscriptions.retrieve(s.subscription as string));
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await save(event.data.object as Stripe.Subscription);
      break;
  }
  return new Response("ok");
});
