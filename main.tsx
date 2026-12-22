import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Package,
  Warehouse,
  Truck,
  ChartColumn,
  Trash2,
  Settings,
  Plus,
  Search,
  ArrowRight,
  Bell,
  Wallet,
  TrendingUp,
  FileSpreadsheet,
  Archive,
  Upload,
  ChevronRight,
} from "lucide-react";
import {
  type Book,
  type Item,
  cloud,
  fresh,
  read,
  save,
  backup,
  restore,
  excel,
  today,
  profit,
  sold,
  kleinanzeigenDue,
  nr,
  platforms,
  states,
} from "./data";
import { Editor, datum, euro } from "./Editor";
import { Photo } from "./Photo";
import "./style.css";

const themes = ["Light", "Dark", "Cozy"] as const;

const pages = [
  "Übersicht",
  "Artikel",
  "Lager",
  "Versand",
  "Finanzen",
  "Aufgaben",
  "Papierkorb",
  "Einstellungen",
];
const icons = [
  LayoutDashboard,
  Package,
  Warehouse,
  Truck,
  ChartColumn,
  Bell,
  Trash2,
  Settings,
];
function tasks(a: Item) {
  const t: string[] = [];
  if (kleinanzeigenDue(a)) t.push("Kleinanzeigen verlängern");
  if (sold(a)) {
    if (!a.paid) t.push("Zahlung prüfen");
    if (a.delivery === "Offen") t.push("Übergabe offen");
    for (const p of platforms)
      if (a.listings[p].active && p !== a.channel) t.push(p + " deaktivieren");
  }
  return t.join(" · ");
}
function Login() {
  const [error, E] = useState("");
  return (
    <div className="shade">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const { error } = await cloud!.auth.signInWithPassword({
            email: String(d.get("email")),
            password: String(d.get("password")),
          });
          if (error) E(error.message);
          else location.reload();
        }}
      >
        <fieldset>
          <h2>Verkaufskontor</h2>
          <label>
            E-Mail
            <input type="email" name="email" required />
          </label>
          <label>
            Passwort
            <input type="password" name="password" required />
          </label>
          <p>{error}</p>
          <button className="primary">Anmelden</button>
        </fieldset>
      </form>
    </div>
  );
}
function App() {
  const [book, D] = useState<Book>(),
    [login, L] = useState(false),
    [page, G] = useState(0),
    [query, Q] = useState(""),
    [filter, F] = useState(""),
    [edit, A] = useState<Item>(),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [theme, T] = useState<(typeof themes)[number]>(() => {
      const stored = localStorage.theme;
      if (
        stored === "dark" ||
        (stored === "auto" &&
          matchMedia("(prefers-color-scheme: dark)").matches)
      )
        return "Dark";
      return stored === "cozy" ? "Cozy" : "Light";
    }),
    [month, M] = useState("");
  useEffect(() => {
    document.documentElement.dataset.theme = theme.toLowerCase();
    localStorage.theme = theme.toLowerCase();
  }, [theme]);
  async function run(fn: () => Promise<void>) {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    run(async () => {
      if (cloud && !(await cloud.auth.getSession()).data.session) {
        L(true);
        return;
      }
      const b = await read();
      D(b);
      if (location.hash) {
        const a = b.items.find((a) => "#" + a.id === location.hash);
        if (a) A(a);
        else E("Artikel in diesem Datenbestand nicht gefunden.");
      }
    });
  }, []);
  useEffect(() => {
    const open = () => {
      const a = book?.items.find((i) => "#" + i.id === location.hash);
      if (a) A(a);
    };
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [book]);
  if (login) return <Login />;
  if (!book) return <main>{error || "Kontor wird geöffnet …"}</main>;
  const live = book.items.filter((a) => !a.deleted),
    stock = live.filter((a) => !sold(a)),
    sales = live.filter(sold).sort((a, b) => b.soldAt.localeCompare(a.soldAt)),
    due = live.filter(tasks),
    ship = sales.filter((a) => a.delivery === "Offen");
  const selected = sales.filter(
    (a) => page !== 4 || a.soldAt.startsWith(month),
  );
  const sum = (list: Item[], fn: (i: Item) => number) =>
    list.reduce((v, a) => v + fn(a), 0);
  const revenue = (a: Item) => a.sale + a.received;
  const visible = [
    live,
    live,
    [...stock].sort((a, b) => a.location.localeCompare(b.location)),
    sales,
    selected,
    due,
    book.items.filter((a) => a.deleted),
    [],
  ][page].filter(
    (a) =>
      (!filter || filter === a.state) &&
      [
        nr(a),
        a.name,
        a.category,
        a.location,
        a.description,
        a.tracking,
        ...platforms.filter(
          (p) => a.listings[p].active || (sold(a) && p === a.channel),
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const groups =
    page <= 1
      ? [
          { title: "Offene Artikel", items: visible.filter((a) => !sold(a)) },
          {
            title: "Verkaufte Artikel",
            items: visible
              .filter(sold)
              .sort((a, b) => b.soldAt.localeCompare(a.soldAt)),
          },
        ]
      : [{ title: "", items: visible }];
  function go(i: number) {
    G(i);
    Q("");
    F("");
    M("");
  }
  function close() {
    A(undefined);
    history.replaceState(null, "", "/");
  }
  return (
    <>
      <aside>
        <h2>
          <img src="/icon.svg" alt="" />
          Verkaufskontor
        </h2>
        <nav>
          {pages.map((p, i) => {
            const Icon = icons[i];
            return (
              <button
                key={p}
                className={page === i ? "active" : ""}
                onClick={() => go(i)}
              >
                <Icon />
                {p}
                {i === 5 && due.length > 0 && <b>{due.length}</b>}
              </button>
            );
          })}
        </nav>
        <small>{cloud ? "Cloud · Supabase" : "Lokaler Speicher"}</small>
      </aside>
      <main>
        <header>
          <div>
            <small>MEIN KONTOR / {datum(today())}</small>
            <h1>{pages[page]}</h1>
          </div>
          <div className="actions">
            <div className="theme-picker" role="group" aria-label="Design">
              {themes.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={theme === option}
                  onClick={() => T(option)}
                >
                  {option}
                </button>
              ))}
            </div>
            <button
              className="primary"
              disabled={busy}
              onClick={() => A(fresh(book.items))}
            >
              <Plus />
              Neuer Artikel
            </button>
          </div>
        </header>
        {error && <p role="alert">{error}</p>}
        {page === 4 && (
          <div className="actions">
            <label>
              Verkaufsmonat
              <input
                type="month"
                value={month}
                onChange={(e) => M(e.target.value)}
              />
            </label>
            <button onClick={() => M("")}>Alle Monate</button>
          </div>
        )}
        {(page === 0 || page === 4) && (
          <>
            <div className="metrics">
              {[
                ["Umsatz", euro(sum(selected, revenue)), Wallet],
                ["Ergebnis", euro(sum(selected, profit)), TrendingUp],
                ["Auf Lager", stock.length, Package],
                ["Übergabe offen", ship.length, Truck],
              ].map(([label, value, Icon]: any, i) => (
                <button key={label} onClick={() => go([4, 4, 2, 3][i])}>
                  <span>
                    <Icon />
                    {label}
                  </span>
                  <strong>{value}</strong>
                </button>
              ))}
            </div>
            <div className="split">
              <article>
                <h3>Umsatz nach Plattform</h3>
                {platforms.map((p, i) => {
                  const n = sum(
                    selected.filter((a) => a.channel === p),
                    revenue,
                  );
                  return (
                    <div key={p} className="bar">
                      <span>
                        {p}
                        <b>{euro(n)}</b>
                      </span>
                      <div>
                        <div
                          style={{
                            background: ["#68b851", "#099399", "#5484dc"][i],
                            width:
                              (n / (sum(selected, revenue) || 1)) * 100 + "%",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </article>
              <article>
                <h3>{page === 0 ? "Offene Aufgaben" : "Verkaufsbilanz"}</h3>
                {page === 0 ? (
                  due.length ? (
                    due.slice(0, 3).map((a) => (
                      <button
                        className={`line${kleinanzeigenDue(a) ? " renewal-due" : ""}`}
                        key={a.id}
                        onClick={() => A(a)}
                      >
                        <span>
                          {a.name}
                          <small>{tasks(a)}</small>
                        </span>
                        <ArrowRight />
                      </button>
                    ))
                  ) : (
                    <p>
                      Keine fälligen Aufgaben. Hier erscheinen offene Zahlungen,
                      Sendungen und anstehende Anzeigenverlängerungen.
                    </p>
                  )
                ) : (
                  <>
                    <p>
                      {selected.length} Verkäufe ·{" "}
                      {euro(
                        sum(
                          selected,
                          (a) => a.cost + a.shipping + a.packing + a.fees,
                        ),
                      )}{" "}
                      Kosten
                    </p>
                    <p>
                      Ausstehende Zahlungen ·{" "}
                      {euro(
                        sum(
                          selected.filter((a) => !a.paid),
                          revenue,
                        ),
                      )}
                    </p>
                    <p>
                      Umsatz enthält erhaltenes Porto. Lager und offene
                      Übergaben gelten für alle Monate.
                    </p>
                  </>
                )}
              </article>
            </div>
          </>
        )}
        {page === 2 && (
          <h3>Gebundenes Kapital · {euro(sum(stock, (a) => a.cost))}</h3>
        )}
        {page === 7 ? (
          <article>
            <h3>{cloud ? "Cloud-Speicher" : "Lokaler Speicher"}</h3>
            <p>
              {cloud
                ? "Daten beim Öffnen neu laden."
                : "Deine Daten liegen nur in diesem Browser auf diesem Gerät. Beim Löschen der Websitedaten gehen sie verloren."}{" "}
              Sichere regelmäßig alle Daten einschließlich Bildern, Belegen und
              Papierkorb als ZIP.
            </p>
            <div className="actions">
              <button disabled={busy} onClick={() => run(() => backup(book))}>
                <Archive />
                Backup erstellen
              </button>
              <label className="button">
                <Upload />
                Backup einspielen
                <input
                  hidden
                  type="file"
                  accept=".zip"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (
                      f &&
                      confirm("Alle Artikel durch diese Sicherung ersetzen?")
                    )
                      run(async () => {
                        D(await save(book, await restore(f)));
                      });
                  }}
                />
              </label>
              {cloud && (
                <button
                  onClick={async () => {
                    await cloud!.auth.signOut();
                    location.reload();
                  }}
                >
                  Abmelden
                </button>
              )}
            </div>
            {busy && <p>Bitte warten …</p>}
          </article>
        ) : (
          <article>
            <header>
              <h3>
                {page === 0 ? "Zuletzt bearbeitet" : pages[page]} ·{" "}
                {visible.length}
              </h3>
              <button
                disabled={busy || !visible.length}
                onClick={() => run(() => excel(visible))}
              >
                <FileSpreadsheet />
                Excel
              </button>
            </header>
            <div className="tools">
              <label>
                <Search />
                <input
                  placeholder="Artikel, Nummer, Lagerort …"
                  value={query}
                  onChange={(e) => Q(e.target.value)}
                />
              </label>
              {(page < 3 || page > 4) && (
                <select
                  aria-label="Statusfilter"
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">Alle Status</option>
                  {states.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
            {!!visible.length &&
              groups.map((group) => (
                <div key={group.title} className="article-group">
                  {group.title && (
                    <h3 className="group-heading">
                      {group.title} <small>{group.items.length}</small>
                    </h3>
                  )}
                  {!group.items.length && (
                    <p>Keine {group.title.toLowerCase()}.</p>
                  )}
                  {group.items.map((a) => (
                    <div
                      className={`line product${kleinanzeigenDue(a) ? " renewal-due" : ""}`}
                      key={a.id}
                    >
                      <Photo file={a.files.find((f) => !f.receipt)} />
                      <span>
                        <b>{a.name}</b>
                        <small>
                          {nr(a)} ·{" "}
                          {a.location || a.category || "Ohne Lagerort"}
                        </small>
                        {page !== 5 && kleinanzeigenDue(a) && (
                          <small className="renewal-label">
                            <Bell /> Kleinanzeigen verlängern
                          </small>
                        )}
                        {page === 5 && <small>{tasks(a)}</small>}
                        {sold(a) && page <= 1 && <small>{a.channel}</small>}
                      </span>
                      <span className="product-status">
                        <em>
                          {page === 3
                            ? a.delivery
                            : page === 4
                              ? a.channel
                              : a.state}
                        </em>
                        {(page <= 2 || page === 5) &&
                          platforms.some((p) => a.listings[p].active) && (
                            <span className="platform-badges">
                              {platforms
                                .filter((p) => a.listings[p].active)
                                .map((p) => {
                                  const url = a.listings[p].url;
                                  const badge = {
                                    className: "platform-badge",
                                    "data-platform": p,
                                    children: p[0].toUpperCase(),
                                  };
                                  return /^https:\/\//i.test(url) ? (
                                    <a
                                      key={p}
                                      {...badge}
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={p + "-Anzeige öffnen"}
                                      title={p + "-Anzeige öffnen"}
                                    />
                                  ) : (
                                    <abbr
                                      key={p}
                                      {...badge}
                                      title={p + " aktiv"}
                                    />
                                  );
                                })}
                            </span>
                          )}
                      </span>
                      <b>
                        {euro(
                          page === 4 ? profit(a) : sold(a) ? a.sale : a.price,
                        )}
                        <small>
                          {page === 4
                            ? "Ergebnis"
                            : sold(a)
                              ? datum(a.soldAt)
                              : "Wunschpreis"}
                        </small>
                      </b>
                      <button
                        type="button"
                        className="product-open"
                        aria-label={a.name + " bearbeiten"}
                        onClick={() => A(a)}
                      />
                      <ChevronRight />
                    </div>
                  ))}
                </div>
              ))}
            {!visible.length && (
              <div className="empty">
                <Package />
                <h3>
                  {book.items.length || query || filter
                    ? "Keine passenden Artikel"
                    : "Dein erster Artikel"}
                </h3>
                {!book.items.length && (
                  <button onClick={() => A(fresh([]))}>
                    Artikel anlegen <ArrowRight />
                  </button>
                )}
              </div>
            )}
          </article>
        )}
      </main>
      {edit && (
        <Editor
          key={edit.id}
          item={edit}
          close={close}
          commit={async (a) => {
            D(
              await save(book, [a, ...book.items.filter((i) => i.id !== a.id)]),
            );
            close();
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
