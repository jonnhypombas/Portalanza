import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const chavePublica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** Falso quando as variáveis de ambiente não foram configuradas. */
export const bancoConfigurado = Boolean(url && chavePublica);

/**
 * Cliente usado no navegador. A chave é publicável de propósito: quem
 * protege os dados são as políticas de acesso (RLS) definidas em
 * supabase/migrations/0001_portaria.sql, não o segredo da chave.
 */
export const supabase = createClient(
  url || "https://exemplo.supabase.co",
  chavePublica || "sem-chave",
  { auth: { persistSession: true, autoRefreshToken: true } },
);
