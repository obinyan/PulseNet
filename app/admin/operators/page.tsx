"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Card } from "@/components/Cards";
import { Chips, Empty, PageHead } from "@/components/ui";
import { useAdmin } from "@/lib/admin-store";
import { day } from "@/lib/format";

const FILTERS = ["All", "Active", "Suspended"] as const;

export default function OperatorsPage() {
  const { operators, setStatus, role, operatorError, ready } = useAdmin();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [q, setQ] = useState("");
  const list = useMemo(() => operators.filter((o) => (filter === "All" || o.status === filter.toLowerCase()) && `${o.business} ${o.name} ${o.email} ${o.phone}`.toLowerCase().includes(q.toLowerCase())), [operators, filter, q]);
  const cols = "1.5fr 1.2fr 1.5fr 1.1fr 1fr .9fr 1.1fr";
  return (
    <>
      <PageHead title="Operators" sub={`${operators.length} ${operators.length === 1 ? "operator" : "operators"}`} />
      <div className="toolbar">
        <Chips items={FILTERS} value={filter} onChange={setFilter} />
        <input className="fi" placeholder="Search operators" aria-label="Search operators" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {operatorError && <p className="err" role="alert">{operatorError}</p>}
      <div>
        <Card title="All operators">
          <div className="scroll"><div style={{ minWidth: 820 }}>
            <div className="tb h" style={{ gridTemplateColumns: cols }}><div>Business</div><div>Owner</div><div>Email</div><div>Phone</div><div>Joined</div><div>Status</div><div /></div>
            {list.map((o) => (
              <div className="tb" key={o.id} style={{ gridTemplateColumns: cols }}>
                <div><Link href={`/admin/operators/${o.id}`} style={{ color: "inherit", fontWeight: 700 }}>{o.business || "Unnamed"}</Link></div><div>{o.name || "None"}</div><div style={{ overflowWrap: "anywhere" }}>{o.email || "None"}</div><div>{o.phone || "None"}</div><div>{day(o.createdAt)}</div>
                <div><span className="pill">{o.status === "active" ? "Active" : "Suspended"}</span></div>
                <div style={{ display: "flex", gap: 10 }}>
                  <Link className="linkbtn" href={`/admin/operators/${o.id}`}>View</Link>
                  {role === "super_admin" && <button className="linkbtn" onClick={() => setStatus(o.id, o.status === "active" ? "suspended" : "active")}>{o.status === "active" ? "Suspend" : "Activate"}</button>}
                </div>
              </div>
            ))}
          </div></div>
          {list.length === 0 && <Empty>{!ready ? "Loading operators…" : operators.length === 0 ? "No operators yet. They appear here when someone signs up." : "No operators match your filter."}</Empty>}
        </Card>
      </div>
    </>
  );
}
