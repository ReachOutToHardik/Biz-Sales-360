"use client";

import { useState } from "react";
import { useDb } from "./DbProvider";
import { ask, toast } from "./Notify";
import { Field, Modal } from "./ui";
import type { Staff } from "@/lib/types";

/** Owner gives a person a login for the Team or Project manager screen, resets it, or removes it. */
export default function LoginForm({ person, onClose }: { person: Staff; onClose: () => void }) {
  const { reload } = useDb();
  const has = !!person.authId;
  const [email, setEmail] = useState(person.email ?? "");
  const [access, setAccess] = useState<"team" | "manager">(person.access ?? "team");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const call = async (method: "POST" | "DELETE", body: object) => {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/users", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "Could not save");
      await reload();
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!has && password.length < 6) return toast("Set a password of at least 6 characters", "error");
    if (await call("POST", { staffId: person.id, email, access, password: password || undefined })) {
      toast(has ? (password ? "Login updated, new password set" : "Login updated") : `${person.name} can now log in`);
      onClose();
    }
  };
  const remove = async () => {
    const ok = await ask({ title: `Remove ${person.name}'s login?`, message: "They won't be able to log in. Their reports and hours stay.", confirmText: "Remove login", danger: true });
    if (ok && (await call("DELETE", { staffId: person.id }))) {
      toast("Login removed");
      onClose();
    }
  };
  const suggest = () => {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint32Array(10));
    setPassword(Array.from(bytes, (b) => chars[b % chars.length]).join(""));
    setShow(true);
  };

  return (
    <Modal
      title={has ? `Login · ${person.name}` : `Give ${person.name} a login`}
      onClose={onClose}
      footer={
        <>
          {has && <button className="btn danger" style={{ marginRight: "auto" }} onClick={remove} disabled={busy}>Remove login</button>}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" onClick={save} disabled={busy}>{busy ? "Saving…" : has ? "Save" : "Create login"}</button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Email" req full><input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@mining360services.com" /></Field>
        <div className="f full">
          <label>What they can see</label>
          <div className="seg">
            <button type="button" className={access === "team" ? "on" : ""} onClick={() => setAccess("team")}>Team member</button>
            <button type="button" className={access === "manager" ? "on" : ""} onClick={() => setAccess("manager")}>Project manager</button>
          </div>
          <span className="muted" style={{ fontSize: 12.5 }}>
            {access === "team"
              ? "Their own projects and their daily work report. Nothing else."
              : "All projects, choosing who works on them, and everyone's daily reports. No invoices, payments or salaries."}
          </span>
        </div>
        <Field label={has ? "New password (leave empty to keep the current one)" : "Password"} req={!has} full>
          <div className="input-btn">
            <input type={show ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="btn ghost sm" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
            <button type="button" className="btn ghost sm" onClick={suggest}>Suggest</button>
          </div>
        </Field>
        <div className="calc">
          {person.name} logs in on the same login page with this email and password, and goes straight to the {access === "team" ? "Team" : "Project manager"} screen. Share the password with them yourself.
        </div>
      </div>
    </Modal>
  );
}
