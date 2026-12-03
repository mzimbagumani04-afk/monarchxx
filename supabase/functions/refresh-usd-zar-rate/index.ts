import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: jsonHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401, headers: jsonHeaders });

    const rateResponse = await fetch("https://api.frankfurter.app/latest?from=USD&to=ZAR");
    if (!rateResponse.ok) return new Response(JSON.stringify({ error: "Exchange rate unavailable." }), { status: 502, headers: jsonHeaders });
    const rateData = await rateResponse.json() as { rates?: { ZAR?: number } };
    const rate = Number(rateData.rates?.ZAR);
    if (!Number.isFinite(rate) || rate < 1 || rate > 100) return new Response(JSON.stringify({ error: "Exchange rate unavailable." }), { status: 502, headers: jsonHeaders });

    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: storeError } = await serviceClient.rpc("set_usd_zar_rate", { p_rate: rate });
    if (storeError) return new Response(JSON.stringify({ error: "Exchange rate could not be saved." }), { status: 500, headers: jsonHeaders });

    return new Response(JSON.stringify({ rate }), { status: 200, headers: jsonHeaders });
  } catch {
    return new Response(JSON.stringify({ error: "Exchange rate could not be refreshed." }), { status: 500, headers: jsonHeaders });
  }
});
