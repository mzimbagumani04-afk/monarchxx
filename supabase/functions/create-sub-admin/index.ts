import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const OWNER_CONFIRMATION_CODE = "9808175959086";
const SUB_ADMIN_EMAIL_DOMAIN = "sub-admin.monarch.app";
const MIN_AGE = 18;

const REQUIRED_TEXT: Record<string, { min: number; max: number }> = {
  first_name: { min: 1, max: 100 },
  surname: { min: 1, max: 100 },
  email: { min: 3, max: 254 },
  residence: { min: 1, max: 300 },
  phone: { min: 6, max: 30 },
  country: { min: 1, max: 100 },
  emergency_contact_name: { min: 1, max: 150 },
  emergency_contact_phone: { min: 6, max: 30 },
};

const OPTIONAL_TEXT: Record<string, number> = { role_position: 100, notes: 2000 };

const PHONE_PATTERN = /^\+?[0-9 ()-]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SubAdminInput = Record<keyof typeof REQUIRED_TEXT | keyof typeof OPTIONAL_TEXT | "date_of_birth", string> & { id_number: string };
type Checked = { ok: true; values: SubAdminInput } | { ok: false; field: string; message: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const fail = (field: string, message: string): Checked => ({ ok: false, field, message });

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function ageOn(dob: string, today: Date): number {
  const [y, m, d] = dob.split("-").map(Number);
  const month = today.getUTCMonth() + 1;
  const beforeBirthday = month < m || (month === m && today.getUTCDate() < d);
  return today.getUTCFullYear() - y - (beforeBirthday ? 1 : 0);
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function checkSouthAfricanId(idNumber: string, dob: string): string | null {
  const [y, m, d] = dob.split("-");
  if (idNumber.slice(0, 2) !== y.slice(2) || idNumber.slice(2, 4) !== m || idNumber.slice(4, 6) !== d) {
    return "The ID number does not match the date of birth.";
  }
  if (idNumber[10] !== "0" && idNumber[10] !== "1") return "The ID number is not valid.";
  if (!passesLuhn(idNumber)) return "The ID number is not valid.";
  return null;
}

function validateInput(raw: Record<string, unknown>): Checked {
  const values = {} as SubAdminInput;

  for (const [field, { min, max }] of Object.entries(REQUIRED_TEXT)) {
    const value = typeof raw[field] === "string" ? raw[field].trim() : "";
    if (value.length < min || value.length > max) return fail(field, `Check the ${field.replace(/_/g, " ")} field.`);
    values[field as keyof typeof REQUIRED_TEXT] = value;
  }

  for (const [field, max] of Object.entries(OPTIONAL_TEXT)) {
    const value = typeof raw[field] === "string" ? raw[field].trim() : "";
    if (value.length > max) return fail(field, `Keep this under ${max} characters.`);
    values[field as keyof typeof OPTIONAL_TEXT] = value;
  }

  if (!EMAIL_PATTERN.test(values.email)) return fail("email", "Enter a valid email address.");
  if (!PHONE_PATTERN.test(values.phone)) return fail("phone", "Enter a valid phone number.");
  if (!PHONE_PATTERN.test(values.emergency_contact_phone)) return fail("emergency_contact_phone", "Enter a valid phone number.");

  const dob = typeof raw.date_of_birth === "string" ? raw.date_of_birth.trim() : "";
  if (!isRealDate(dob)) return fail("date_of_birth", "Enter a valid date of birth.");
  if (ageOn(dob, new Date()) < MIN_AGE) return fail("date_of_birth", `The sub-admin must be at least ${MIN_AGE} years old.`);
  values.date_of_birth = dob;

  const idNumber = typeof raw.id_number === "string" ? raw.id_number.trim() : "";
  if (idNumber) {
    if (!/^\d{13}$/.test(idNumber)) return fail("id_number", "The ID number must be 13 digits.");
    const idProblem = checkSouthAfricanId(idNumber, dob);
    if (idProblem) return fail("id_number", idProblem);
  }
  values.id_number = idNumber;

  if (raw.confirmation_code !== OWNER_CONFIRMATION_CODE) {
    return fail("confirmation_code", "The owner confirmation code is incorrect.");
  }

  return { ok: true, values };
}

function randomDigits(count: number): string {
  const values = new Uint32Array(count);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => String(value % 10)).join("");
}

async function findFreeUsername(admin: SupabaseClient): Promise<string | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `AR${randomDigits(6)}DJW`;
    const { data, error } = await admin.from("sub_admins").select("user_id").eq("username", candidate).maybeSingle();
    if (error) throw error;
    if (!data) return candidate;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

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
    const ownerId = userData.user.id;

    const { data: caller, error: callerError } = await admin.from("app_profiles").select("role").eq("id", ownerId).maybeSingle();
    if (callerError) return json({ error: "Could not verify your access." }, 500);
    if (caller?.role !== "owner") return json({ error: "Only the owner can create sub-admins." }, 403);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "The request could not be read." }, 400);

    const checked = validateInput(body as Record<string, unknown>);
    if (!checked.ok) return json({ error: checked.message, field: checked.field }, 400);
    const input = checked.values;

    if (input.id_number) {
      const { data: duplicate, error: duplicateError } = await admin
        .from("sub_admin_details")
        .select("user_id")
        .eq("id_number", input.id_number)
        .maybeSingle();
      if (duplicateError) return json({ error: "Could not check the ID number." }, 500);
      if (duplicate) return json({ error: "A sub-admin with this ID number already exists.", field: "id_number" }, 409);
    }

    const username = await findFreeUsername(admin);
    if (!username) return json({ error: "Could not generate a free username. Try again." }, 500);
    const password = `DK${randomDigits(8)}WJ`;
    const email = `${username.toLowerCase()}@${SUB_ADMIN_EMAIL_DOMAIN}`;

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: username },
    });
    if (createError || !created.user) return json({ error: "The sub-admin account could not be created." }, 500);
    const newId = created.user.id;

    const rollback = async () => {
      await admin.auth.admin.deleteUser(newId);
    };

    const { error: profileError } = await admin.from("app_profiles").upsert({
      id: newId,
      email,
      display_name: username,
      role: "sub_admin",
      first_name: input.first_name,
      surname: input.surname,
      country: input.country,
      date_of_birth: input.date_of_birth,
    });
    if (profileError) {
      await rollback();
      return json({ error: "The sub-admin profile could not be saved." }, 500);
    }

    const { error: detailsError } = await admin.from("sub_admin_details").insert({
      user_id: newId,
      first_name: input.first_name,
      surname: input.surname,
      email: input.email,
      residence: input.residence,
      id_number: input.id_number || null,
      phone: input.phone,
      date_of_birth: input.date_of_birth,
      country: input.country,
      emergency_contact_name: input.emergency_contact_name,
      emergency_contact_phone: input.emergency_contact_phone,
      role_position: input.role_position || null,
      notes: input.notes || null,
      created_by: ownerId,
    });
    if (detailsError) {
      await rollback();
      if (detailsError.code === "23505") return json({ error: "A sub-admin with this ID number already exists.", field: "id_number" }, 409);
      return json({ error: "The sub-admin details could not be saved." }, 500);
    }

    const { error: registryError } = await admin.from("sub_admins").insert({ user_id: newId, username, created_by: ownerId });
    if (registryError) {
      await rollback();
      return json({ error: "The sub-admin could not be registered." }, 500);
    }

    await admin.from("admin_logs").insert({ message: `Sub-admin ${username} created`, detail: "Created by the owner" });

    return json({ username, password });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return json({ error: message }, 500);
  }
});
