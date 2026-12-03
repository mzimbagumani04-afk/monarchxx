import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

type Body = { groupType: "clan" | "team"; groupId: string; amount: number; reason?: string };
type RateResponse = { rates?: { ZAR?: number } };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const body = await req.json() as Body;
    if (!body.groupType || !body.groupId || !Number.isFinite(body.amount) || body.amount <= 0) return new Response(JSON.stringify({ error: "Invalid contribution." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { data: profile, error: profileError } = await client.from("player_profiles").select("currency").eq("id", userData.user.id).maybeSingle();
    if (profileError || !profile?.currency) return new Response(JSON.stringify({ error: "Wallet currency is not configured." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { data: groupCurrency, error: groupError } = await client.rpc("group_wallet_currency", { p_group_type: body.groupType, p_group_id: body.groupId });
    if (groupError || !groupCurrency) return new Response(JSON.stringify({ error: "Group wallet currency is not set." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    let rate = 1;
    if (profile.currency !== groupCurrency) {
      const rateResponse = await fetch("https://api.frankfurter.app/latest?from=USD&to=ZAR");
      if (!rateResponse.ok) throw new Error("Exchange rate unavailable");
      const rateData = await rateResponse.json() as RateResponse;
      rate = Number(rateData.rates?.ZAR);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("Exchange rate unavailable");
    }

    const { data, error } = await client.rpc("convert_group_contribution", { p_group_type: body.groupType, p_group_id: body.groupId, p_amount: body.amount, p_reason: body.reason ?? null, p_exchange_rate: rate });
    if (error) return new Response(JSON.stringify({ error: "Contribution could not be completed." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    return new Response(JSON.stringify(data), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch {
    return new Response(JSON.stringify({ error: "Contribution could not be completed." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
