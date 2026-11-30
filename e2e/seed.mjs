// Dados de teste para os testes de ponta a ponta. Roda SÓ contra o Supabase local
// (`supabase start`): recusa qualquer endereço que não seja 127.0.0.1/localhost, para nunca
// gravar nada no banco de produção.
//
// Cria: dona (clínica com plano liberado, 2 procedimentos e 2 conversas), equipe (só Conversas e
// Funil, na clínica da dona), admin (sem clínica), financeiro (admin só com a aba Faturamento) e a dona de outra clínica (plano liberado, sem
// pacientes), para conferir que uma clínica não vê a outra. Senha de todos: E2E_PASSWORD.

import { createHmac } from "node:crypto";
import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SECRET_KEY ?? "";
const password = process.env.E2E_PASSWORD ?? "Teste-12345";

const host = new URL(url).hostname;
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error(`seed: recusado, ${host} não é o Supabase local.`);
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false } });

async function user(email, clinicName) {
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { clinic_name: clinicName, full_name: `${email} teste` },
  });
  if (error) throw new Error(`${email}: ${error.message}`);
  return data.user.id;
}

const must = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};

const owner = await user("dona@teste.local", "Clínica Teste");
const staff = await user("equipe@teste.local", "Clínica da Equipe");
const admin = await user("admin@teste.local", "Clínica do Admin");
const otherOwner = await user("outra@teste.local", "Outra Clínica");
const finance = await user("financeiro@teste.local", "Clínica do Financeiro");

const clinic = must(
  await db
    .from("clinic_members")
    .select("clinic_id")
    .eq("user_id", owner)
    .single(),
).clinic_id;

// Equipe, admin e financeiro não ficam com a clínica criada no cadastro.
for (const id of [staff, admin, finance]) {
  const { clinic_id } = must(
    await db
      .from("clinic_members")
      .select("clinic_id")
      .eq("user_id", id)
      .single(),
  );
  must(await db.from("clinics").delete().eq("id", clinic_id));
}
must(
  await db.from("clinic_members").insert({
    clinic_id: clinic,
    user_id: staff,
    role: "staff",
    permissions: ["conversas", "funil"],
  }),
);
must(await db.from("profiles").update({ is_admin: true }).eq("id", admin));
// Alguém da equipe LumenzIA que só pode abrir a aba Faturamento do admin.
must(
  await db
    .from("profiles")
    .update({ is_admin: true, admin_areas: ["faturamento"] })
    .eq("id", finance),
);

// O /admin exige a verificação em duas etapas: cadastra o app autenticador de quem é da equipe
// e guarda as chaves para os testes gerarem o código (e2e/.mfa.json, fora do git).
function totp(secret, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const mfaSecrets = {};
for (const email of ["admin@teste.local", "financeiro@teste.local"]) {
  const client = createClient(url, publishable, {
    auth: { persistSession: false },
  });
  must(await client.auth.signInWithPassword({ email, password }));
  const factor = must(
    await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "e2e" }),
  );
  must(
    await client.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: totp(factor.totp.secret),
    }),
  );
  mfaSecrets[email] = factor.totp.secret;
}
writeFileSync(
  new URL("./.mfa.json", import.meta.url),
  JSON.stringify(mfaSecrets, null, 2),
);

const plan = must(
  await db.from("plans").select("id").order("id").limit(1).single(),
).id;
const now = Date.now();
const otherClinic = must(
  await db
    .from("clinic_members")
    .select("clinic_id")
    .eq("user_id", otherOwner)
    .single(),
).clinic_id;
must(
  await db.from("subscriptions").insert(
    [clinic, otherClinic].map((clinic_id) => ({
      clinic_id,
      plan_id: plan,
      status: "authorized",
      is_grant: true,
      current_period_start: new Date(now).toISOString(),
      current_period_end: new Date(now + 30 * 86_400_000).toISOString(),
    })),
  ),
);

must(
  await db.from("services").insert([
    {
      clinic_id: clinic,
      name: "Limpeza de pele",
      duration_minutes: 60,
      kind: "procedimento",
    },
    {
      clinic_id: clinic,
      name: "Avaliação",
      duration_minutes: 30,
      kind: "avaliacao",
    },
  ]),
);

const stage = must(
  await db
    .from("pipeline_stages")
    .select("id")
    .eq("clinic_id", clinic)
    .order("sort_order")
    .limit(1)
    .single(),
).id;

async function conversation(phone, name, state, lines) {
  const contact = must(
    await db
      .from("contacts")
      .insert({ clinic_id: clinic, phone, name, stage_id: stage })
      .select("id")
      .single(),
  ).id;
  const conv = must(
    await db
      .from("conversations")
      .insert({
        clinic_id: clinic,
        contact_phone: phone,
        contact_id: contact,
        attendance_state: state,
        needs_human_at: state === "ia" ? null : new Date().toISOString(),
      })
      .select("id")
      .single(),
  ).id;
  must(
    await db.from("messages").insert(
      lines.map(([role, content]) => ({
        clinic_id: clinic,
        conversation_id: conv,
        contact_phone: phone,
        role,
        content,
      })),
    ),
  );
}

await conversation("5511999990001", "Maria Teste", "pendente", [
  ["user", "Oi, quanto custa a limpeza de pele?"],
  ["model", "Olá! A limpeza de pele custa R$ 150."],
]);
await conversation("5511999990002", "João Teste", "ia", [
  ["user", "Vocês abrem sábado?"],
]);

console.log(`seed: ok (clínica ${clinic})`);
