"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseSchema, supabaseUrl } from "./env";

const create = () => createBrowserClient(supabaseUrl!, supabaseKey!, { db: { schema: supabaseSchema } });

let client: ReturnType<typeof create> | null = null;

export function supabase() {
  if (!client) client = create();
  return client;
}
