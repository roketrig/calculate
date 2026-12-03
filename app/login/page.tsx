"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

// Kullanıcı adı girilirse "@maliyet.local" eklenir (Supabase e-posta ister)
const USERNAME_DOMAIN = "maliyet.local";

export default function LoginPage() {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const email = user.includes("@") ? user.trim() : `${user.trim().toLowerCase()}@${USERNAME_DOMAIN}`;
    const { error } = await supabase().auth.signInWithPassword({ email, password: pass });
    setBusy(false);
    if (error) {
      setErr(error.message === "Invalid login credentials" ? "Kullanıcı adı veya şifre hatalı." : error.message);
      return;
    }
    window.location.href = "/";
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6 space-y-4">
        <h1 className="text-lg font-semibold">Maliyet Hesap</h1>
        {!supabaseConfigured && (
          <p className="text-sm rounded bg-amber-50 border border-amber-200 p-3 text-amber-900">
            Supabase bağlantısı ayarlı değil. <code>.env.local</code> dosyasına{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> ve <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> ekleyin
            (README&apos;ye bakın).
          </p>
        )}
        <div>
          <label className="lbl" htmlFor="u">Kullanıcı adı veya e-posta</label>
          <input id="u" className="inp inp-box" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} required />
        </div>
        <div>
          <label className="lbl" htmlFor="p">Şifre</label>
          <input id="p" type="password" className="inp inp-box" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required />
        </div>
        {err && <p className="text-sm text-red-700">{err}</p>}
        <button className="btn btn-primary w-full justify-center" disabled={busy || !supabaseConfigured}>
          {busy ? "Giriş yapılıyor…" : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}
