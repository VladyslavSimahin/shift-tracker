import Stripe from "npm:stripe@16";
import { createClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("SITE_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { httpClient: Stripe.createFetchHttpClient() });

export const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/** Пользователь по JWT из заголовка Authorization. */
export async function userFrom(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw new Error("Не авторизован");
  return data.user;
}

/** Возвращаемый адрес должен принадлежать нашему сайту (защита от open redirect). */
export function safeReturn(url: string | undefined) {
  const base = Deno.env.get("SITE_URL")!;
  return url && url.startsWith(base) ? url : base;
}

/** stripe_customer_id пользователя; создаёт клиента при первом обращении. */
export async function customerFor(user: { id: string; email?: string; phone?: string }) {
  const db = admin();
  const { data } = await db.from("subscriptions").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id as string;
  const c = await stripe.customers.create({ email: user.email || undefined, phone: user.phone || undefined, metadata: { user_id: user.id } });
  await db.from("subscriptions").upsert({ user_id: user.id, stripe_customer_id: c.id, status: "none" });
  return c.id;
}
