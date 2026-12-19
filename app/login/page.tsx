"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { isMemberEmail, supabaseConfigured, USERNAME_DOMAIN } from "@/lib/supabase/env";

export default function LoginPage() {
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    // Kullanıcı adına "@calculate.local" eklenir (Supabase e-posta ister). Supabase projesi başka bir
    // uygulamayla ortak olabileceği için yalnızca bu alan adındaki hesaplar kabul edilir.
    const email = user.includes("@") ? user.trim().toLowerCase() : `${user.trim().toLowerCase()}@${USERNAME_DOMAIN}`;
    if (!isMemberEmail(email)) {
      setErr("Bu hesap Calculate için tanımlı değil. Kullanıcı adınızı yazın.");
      return;
    }
    setBusy(true);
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
        <h1 className="text-2xl font-bold tracking-tight">Calculate</h1>
        {!supabaseConfigured && (
          <p className="text-sm rounded bg-amber-50 border border-amber-200 p-3 text-amber-900">
            Supabase bağlantısı ayarlı değil. <code>.env.local</code> dosyasına{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> ve <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> ekleyin
            (README&apos;ye bakın).
          </p>
        )}
        <div>
          <label className="lbl" htmlFor="u">Kullanıcı adı</label>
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
