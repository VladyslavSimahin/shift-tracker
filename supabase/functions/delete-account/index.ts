import { cors, json, userFrom, admin, stripe } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await userFrom(req);
    const db = admin();
    const { data } = await db.from("subscriptions").select("stripe_subscription_id,status").eq("user_id", user.id).maybeSingle();
    if (data?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(data.status)) {
      await stripe.subscriptions.cancel(data.stripe_subscription_id); // не оставляем платную подписку у удалённого аккаунта
    }
    const { error } = await db.auth.admin.deleteUser(user.id); // user_data/subscriptions удаляются каскадом
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
