"use client";

import Link from "next/link";
import { useState } from "react";
import { BackButton } from "@/components/back-button";
import type { FriendSummary } from "@/lib/friends/service";

type Lists = { friends: FriendSummary[]; incoming: FriendSummary[]; outgoing: FriendSummary[] };

const subtleButton =
  "rounded-lg border border-border px-2.5 py-1 text-[12px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg disabled:opacity-50";

export function FriendsPanel({ initial }: { initial: Lists }) {
  const [lists, setLists] = useState<Lists>(initial);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/friends");
    if (res.ok) setLists(await res.json());
  }

  async function sendRequest(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ kind: "error", text: data.error ?? "Couldn't send that request." });
        return;
      }
      setEmail("");
      setNotice({
        kind: "ok",
        text: data.status === "ACCEPTED" ? "They'd already asked you, so you're friends now." : "Request sent. They'll see it next time they open Friends.",
      });
      await refresh();
    } catch {
      setNotice({ kind: "error", text: "Couldn't reach the server. Try again." });
    } finally {
      setSending(false);
    }
  }

  // Accept, decline, cancel and unfriend all come down to one call each; the lists are re-read afterwards so what's on
  // screen is what the server has.
  async function act(friendshipId: string, method: "PATCH" | "DELETE") {
    setBusyId(friendshipId);
    setNotice(null);
    try {
      const res = await fetch(`/api/friends/${friendshipId}`, { method });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setNotice({ kind: "error", text: data.error ?? "That didn't work. Try again." });
        return;
      }
      await refresh();
    } catch {
      setNotice({ kind: "error", text: "Couldn't reach the server. Try again." });
    } finally {
      setBusyId(null);
    }
  }

  function unfriend(f: FriendSummary) {
    if (window.confirm(`Remove ${f.name} from your friends? You'll stop seeing each other's free time and shared modules.`)) {
      void act(f.friendshipId, "DELETE");
    }
  }

  return (
    <div className="min-h-screen bg-page">
      <header className="flex items-start justify-between gap-6 border-b border-border px-6 py-4">
        <div>
          <h1 className="text-[18px] font-semibold text-text1">Friends</h1>
          <p className="mt-0.5 text-[13px] text-text3">
            See when you&rsquo;re both free, and which modules you could take together.
          </p>
        </div>
        <BackButton />
      </header>

      <main className="animate-fade-in max-w-2xl space-y-8 p-6">
        <section>
          <form onSubmit={sendRequest} className="flex gap-2">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Friend's email, the one they signed up to A-Game with"
              aria-label="Friend's email"
              className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-text0 outline-none focus-visible:border-accent"
            />
            <button
              type="submit"
              disabled={sending || !email.trim()}
              className="shrink-0 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
            >
              {sending ? "Sending…" : "Send request"}
            </button>
          </form>
          {notice ? (
            <div
              role="status"
              className={`mt-3 rounded-lg border px-3 py-2 text-[13px] ${
                notice.kind === "ok" ? "border-green-border bg-green-bg text-green" : "border-red-border bg-red-bg text-red"
              }`}
            >
              {notice.text}
            </div>
          ) : null}
        </section>

        {lists.incoming.length > 0 ? (
          <section>
            <h2 className="text-[13px] font-semibold text-text1">Requests for you</h2>
            <ul className="mt-2 space-y-2">
              {lists.incoming.map((f) => (
                <li key={f.friendshipId} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                  <Person f={f} />
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      onClick={() => act(f.friendshipId, "PATCH")}
                      disabled={busyId === f.friendshipId}
                      className="rounded-lg bg-accent px-3 py-1 text-[12px] font-semibold text-white disabled:opacity-50"
                    >
                      Accept
                    </button>
                    <button onClick={() => act(f.friendshipId, "DELETE")} disabled={busyId === f.friendshipId} className={subtleButton}>
                      Decline
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <h2 className="text-[13px] font-semibold text-text1">Your friends</h2>
          {lists.friends.length === 0 ? (
            <p className="mt-2 text-[13px] text-text3">
              No friends yet. Send a request with their email above, or accept one when it arrives.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {lists.friends.map((f) => (
                <li key={f.friendshipId} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
                  <Person f={f} />
                  <div className="flex shrink-0 gap-1.5">
                    <Link href={`/friends/${f.friendshipId}`} className="rounded-lg bg-accent px-3 py-1 text-[12px] font-semibold text-white">
                      Plan together
                    </Link>
                    <button onClick={() => unfriend(f)} disabled={busyId === f.friendshipId} className={subtleButton}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {lists.outgoing.length > 0 ? (
          <section>
            <h2 className="text-[13px] font-semibold text-text1">Waiting for an answer</h2>
            <ul className="mt-2 space-y-2">
              {lists.outgoing.map((f) => (
                <li key={f.friendshipId} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3">
                  <Person f={f} />
                  <button onClick={() => act(f.friendshipId, "DELETE")} disabled={busyId === f.friendshipId} className={subtleButton}>
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}

function Person({ f }: { f: FriendSummary }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[14px] font-semibold text-text0">{f.name}</div>
      {f.name !== f.email ? <div className="truncate text-[12px] text-text3">{f.email}</div> : null}
    </div>
  );
}
