import { cors, json, userFrom, admin, stripe } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const caller = await userFrom(req);
    const db = admin();
    const { userId } = await req.json().catch(() => ({}));
    let target = caller.id;
    if (userId && userId !== caller.id) {
      // удалять чужой аккаунт может только администратор
      const { data: a } = await db.from("admins").select("user_id").eq("user_id", caller.id).maybeSingle();
      if (!a) throw new Error("Нет доступа");
      target = String(userId);
      await db.from("admin_audit").insert({ admin_id: caller.id, admin_email: caller.email, action: "delete_user", target, details: {} });
    }
    const { data } = await db.from("subscriptions").select("stripe_subscription_id,status").eq("user_id", target).maybeSingle();
    if (data?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(data.status)) {
      await stripe.subscriptions.cancel(data.stripe_subscription_id); // не оставляем платную подписку у удалённого аккаунта
    }
    const { error } = await db.auth.admin.deleteUser(target); // user_data/subscriptions удаляются каскадом
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
