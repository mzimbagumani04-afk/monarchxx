import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const DELETE_CONFIRMATION_CODE = "9808175959086";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) return json({ error: "Server is not configured." }, 500);

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Your session has expired. Sign in again." }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Your session has expired. Sign in again." }, 401);

    const { data: caller, error: callerError } = await admin
      .from("app_profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (callerError) return json({ error: "Could not verify your access." }, 500);
    if (caller?.role !== "owner") return json({ error: "Only the main admin can delete player accounts." }, 403);

    const body = await req.json().catch(() => null) as { user_id?: unknown; confirmation_code?: unknown } | null;
    const targetId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json({ error: "Choose a player account to delete." }, 400);
    if (body?.confirmation_code !== DELETE_CONFIRMATION_CODE) return json({ error: "The confirmation code is incorrect." }, 403);
    if (targetId === userData.user.id) return json({ error: "The owner account cannot be deleted here." }, 400);

    const { data: target, error: targetError } = await admin
      .from("player_profiles")
      .select("id")
      .eq("id", targetId)
      .maybeSingle();
    if (targetError) return json({ error: "The player account could not be deleted." }, 500);
    if (!target) return json({ error: "That player account no longer exists." }, 404);

    const { error: profileError } = await admin.from("player_profiles").delete().eq("id", targetId);
    if (profileError) return json({ error: "The player account could not be deleted." }, 500);

    const { error: appProfileError } = await admin
      .from("app_profiles")
      .delete()
      .eq("id", targetId)
      .eq("role", "player");
    if (appProfileError) return json({ error: "The player account could not be deleted." }, 500);

    const { error: deleteError } = await admin.auth.admin.deleteUser(targetId);
    if (deleteError) return json({ error: "The player account could not be deleted." }, 500);

    return json({ success: true });
  } catch (cause) {
    console.error("delete-player-account failed", cause);
    return json({ error: "The player account could not be deleted." }, 500);
  }
});
