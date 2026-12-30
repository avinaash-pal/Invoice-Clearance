"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import type { Staff } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ staff: Staff[] }>("/api/session")
      .then((data) => setStaff(data.staff))
      .catch((err: Error) => setError(err.message));
  }, []);

  async function choose(id: string) {
    await api("/api/session", {
      method: "POST",
      body: JSON.stringify({ staffId: id }),
    });
    router.replace("/pending");
  }

  return (
    <main className="page">
      <div className="card">
        <p className="muted">Raj Engineering Services · Surendranagar & Ankleshwar</p>
        <h1>Vendor Invoice Clearance</h1>
        <p>
          This is a shared trial. After Grok Bot sign-in, choose any staff account,
          including Admin and Accounts. Anyone invited to the app can switch desks.
          Pick the account that matches the work you are doing. Anyone with that role
          can clear invoices waiting in the role queue.
        </p>
        {error && <p className="banner banner-cancel">{error}</p>}
        <div className="login-grid">
          {staff.map((person) => (
            <button
              key={person.id}
              className="btn btn-block"
              style={{ minHeight: 72, justifyContent: "flex-start", padding: 16 }}
              onClick={() => choose(person.id)}
            >
              <span>
                <strong>{person.name}</strong>
                <br />
                <span className="muted">{person.role.toUpperCase()}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
