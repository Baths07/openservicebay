// Customer records. Only used with the local server; the web version never loads this file.
export function customerPages({ $, E, t, api, lists, fillSelect }) {
  const box = $("#customerBody"), STATUS = ["Waiting", "In work", "Ready", "Delivered"];
  const call = (action, v = {}) => api("api/customers/" + action, v);
  let me = {}, view = "list", open = null, search = "", now = "";

  const field = (label, name, more = "") => `<label><span>${E(t(label))}</span><input name="${name}" autocomplete="off" ${more}></label>`;
  const secret = (label, name, kind) => field(label, name, `type="password" minlength="${kind === "new" ? 12 : 1}" maxlength="200" required`).replace('"off"', `"${kind}-password"`);
  const segment = () => `<label><span>${E(t("Vehicle type"))}</span><select name="segment"></select></label>`;
  const visitFields = () => field("Number plate", "plate", 'maxlength="15" required') + segment() + field("Mileage (km)", "km", 'type="number" min="0" max="2000000" step="1" required') +
    `<label class="wide"><span>${E(t("What does the customer want?"))}</span><textarea name="request" maxlength="500" rows="3" required></textarea></label>`;
  const button = (label, act, cls = "") => `<button type="button" class="${cls}" data-act="${act}">${E(t(label))}</button>`;
  const message = '<p class="message" role="status"></p>';
  const say = (m, form) => { // next to the button that was pressed, or under the page's own menu
    if (!box.querySelector(".message")) box.innerHTML = message;
    (box.querySelector(`[data-form="${form}"] .message`) || box.querySelector(".message")).textContent = m;
  };
  const focus = (s) => (box.querySelector(s) || box.querySelector("h2"))?.focus();
  const form = (name, title, inner, submit, extra = "") => `<form class="card" data-form="${name}"><h2 tabindex="-1">${E(t(title))}</h2><div class="fields">${inner}</div><div class="actions"><button class="primary">${E(t(submit))}</button>${message}</div>${extra}</form>`;

  async function run(work, form) {
    try { await work(); } catch (h) {
      if (h.status === 401 && me.user) { me.user = null; await render(); }
      say(t(h.message), form);
    }
  }

  function bar() {
    const tab = (label, name) => `<button type="button" data-act="${name}" aria-pressed="${name === (["open", "new"].includes(view) ? "list" : view)}">${E(t(label))}</button>`;
    return `<nav class="menu" aria-label="${E(t("Customers"))}">${tab("Customers", "list")}${me.role === "Manager" ? tab("Users", "users") + tab("Activity log", "log") : ""}${tab("My password", "mine")}<span class="who"><span>${E(me.user)} · ${E(t(me.role))}</span><button type="button" class="quiet" data-act="logout">${E(t("Sign out"))}</button></span></nav>${message}`;
  }

  async function rows() {
    const asked = search, r = await call("list", { search }), target = box.querySelector("#rows");
    if (!target || asked !== search) return; // a slower, older search must not win
    target.innerHTML = r.rows.map((k) => `<button type="button" class="row" data-act="open" data-id="${E(k.id)}"><b>${E(k.name)}</b><span>${E(k.plate)}</span><span>${E(k.phone)}</span><span>${E(k.day)}</span><em>${E(t(k.status))}</em>${k.due ? `<em class="due">${E(t("Time to delete?"))}</em>` : ""}</button>`).join("") ||
      `<p class="empty">${E(search ? t("Nobody found.") : t("No customers yet."))}</p>${search ? "" : button("Add 3 made-up customers to try it", "samples", "secondary")}`;
  }

  async function render() {
    if (!$("#customers") || $("#customers").hidden) return;
    me = await call("state");
    if (!me.ready) { box.innerHTML = `<section class="card"><p>${E(t("One extra package is needed to lock customer data. Run this, then start the server again:"))}</p><p><code>pip install -r requirements.txt</code></p></section>`; return; }
    if (!me.user) {
      box.innerHTML = me.first
        ? form("first_user", "Create the first manager", field("Name", "name", 'maxlength="40" required') + secret("Password (at least 12 characters)", "password", "new"), "Create", `<p class="caution">${E(t("Write this password down somewhere safe. If every password is lost, nobody can open the customer records again."))}</p>`)
        : form("login", "Sign in", field("Name", "name", 'maxlength="40" required') + secret("Password", "password", "current"), "Sign in");
      return;
    }
    if (view === "new") box.innerHTML = bar() + form("add", "New customer", field("Full name", "name", 'maxlength="80" required') + field("Phone", "phone", 'type="tel" maxlength="25" required') + field("E-mail (optional)", "email", 'maxlength="100"') + visitFields() +
      `<label class="wide check"><input type="checkbox" name="notice" required><span>${E(t("I gave the customer the privacy notice."))}</span></label>`, "Save", `<p class="note">${E(t("Write only what the repair needs. No health, ID number or bank details."))}</p>`);
    else if (view === "open") {
      const k = await call("get", { id: open });
      box.innerHTML = bar() + `<div class="columns"><div class="side">` + form("edit", "Customer", field("Full name", "name", 'maxlength="80" required') + field("Phone", "phone", 'type="tel" maxlength="25" required') + field("E-mail (optional)", "email", 'maxlength="100"'), "Save changes") +
        `<section class="card" data-form="data"><h2>${E(t("This customer's data"))}</h2><p>${E(t("Privacy notice given:"))} ${E(k.notice_date)}</p>${me.role === "Manager" ? `<div class="actions">${button("Download this customer's data", "export")}</div>${message}<div class="actions apart">${button("Delete customer", "delete", "danger")}</div>` : ""}</section></div>
        <div class="side"><section class="card" data-form="status"><h2>${E(t("Visits"))}</h2>${message}${k.visits.map((v) => `<div class="n"><b>${E(v.plate)}</b> <span>${E(v.day)}</span><span>${E(v.km)} km</span><span>${E(t(v.segment))}</span><p>${E(v.request)}</p><select data-visit="${E(v.id)}" aria-label="${E(t("Status"))}">${STATUS.map((s) => `<option value="${s}"${s === v.status ? " selected" : ""}>${E(t(s))}</option>`).join("")}</select></div>`).join("")}</section>` + form("add_visit", "New visit", visitFields(), "Add visit") + "</div></div>";
      const f = box.querySelector("[data-form=edit]").elements; for (const a of ["name", "phone", "email"]) f[a].value = k[a];
      const v = box.querySelector("[data-form=add_visit]").elements; v.plate.value = k.visits[0].plate; now = k.visits[0].segment;
    } else if (view === "users") {
      const r = await call("users");
      box.innerHTML = bar() + `<div class="columns">` + form("add_user", "Add a user", field("Name", "name", 'maxlength="40" required') + secret("Password (at least 12 characters)", "password", "new") + `<label><span>${E(t("Role"))}</span><select name="role"><option value="Advisor">${E(t("Advisor"))}</option><option value="Manager">${E(t("Manager"))}</option></select></label>`, "Add") +
        `<section class="card"><h2>${E(t("Users"))}</h2>${r.rows.map((u) => `<div class="n"><b>${E(u.name)}</b><em>${E(t(u.role))}</em>${u.name === me.user ? "" : `<div class="actions"><button type="button" class="danger" data-act="remove" data-id="${E(u.name)}">${E(t("Remove"))}</button></div>`}</div>`).join("")}<p class="note">${E(t("Advisors add and edit. Only managers delete, download, and manage users."))}</p></section></div>`;
    } else if (view === "log") {
      const r = await call("log");
      box.innerHTML = bar() + `<section class="card"><h2>${E(t("Who did what?"))}</h2><div class="scroll"><table>${r.rows.map((x) => `<tr><td>${E(x.time)}</td><td>${E(x.user)}</td><td>${E(t(x.action))}</td><td>${E(x.customer_id)}</td></tr>`).join("")}</table></div><p class="note">${E(t("The last 100 actions. Customer names are not written here, only the record number."))}</p></section>`;
    } else if (view === "mine") box.innerHTML = bar() + form("password", "My password", secret("Old password", "old", "current") + secret("New password (at least 12 characters)", "password", "new"), "Change");
    else { box.innerHTML = bar() + `<div class="filters search"><input id="search" type="search" maxlength="80" autocomplete="off" placeholder="${E(t("Search by name, phone or plate"))}" aria-label="${E(t("Search by name, phone or plate"))}">${button("New customer", "new", "primary")}</div><div id="rows" aria-live="polite"></div>`; $("#search").value = search; await rows(); }
    box.querySelectorAll("select[name=segment]").forEach((e) => { fillSelect(e, lists.segment); if (view === "open") e.value = now; });
  }

  box.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, action = f.dataset.form, v = Object.fromEntries(new FormData(f)), b = f.querySelector(".primary");
    if (action === "add") v.notice = f.elements.notice.checked;
    if (action === "edit" || action === "add_visit") v.id = open;
    b.disabled = true;
    run(async () => {
      const r = await call(action, v);
      if (action === "add") { open = r.id; view = "open"; } else if (["first_user", "login"].includes(action)) { view = "list"; search = ""; }
      await render();
      if (["first_user", "login"].includes(action)) focus(".menu [aria-pressed=true]");
      else { focus(action === "add" ? "h2" : `[data-form="${action}"] .primary`); say(t("Saved."), action); }
    }, action).finally(() => (b.disabled = false));
  });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const a = b.dataset.act, id = b.dataset.id;
    run(async () => {
      if (a === "open") { open = id; view = "open"; }
      else if (a === "logout") { await call("logout"); view = "list"; open = null; search = ""; }
      else if (a === "samples") await call("samples");
      else if (a === "remove") { if (!confirm(t("Remove this user?"))) return; await call("remove_user", { name: id }); }
      else if (a === "delete") { if (!confirm(t("Delete this customer and all visits? This cannot be undone."))) return; await call("delete", { id: open }); view = "list"; open = null; search = ""; }
      else if (a === "export") { if (!confirm(t("The downloaded file is not locked. Anyone who has it can read it. Continue?"))) return; const u = URL.createObjectURL(new Blob([JSON.stringify(await call("export", { id: open }), null, 2)], { type: "application/json" })), l = document.createElement("a"); l.href = u; l.download = "customer-data.json"; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); return; }
      else view = a;
      await render();
      focus(a === "open" ? "h2" : a === "new" || a === "logout" ? "input[name=name]" : ".menu [aria-pressed=true]");
    }, { export: "data", delete: "data" }[a]);
  });
  box.addEventListener("input", (e) => { if (e.target.id === "search") { search = e.target.value; run(rows); } });
  box.addEventListener("change", (e) => { if (e.target.dataset.visit) run(async () => { await call("status", { id: e.target.dataset.visit, status: e.target.value }); say(t("Saved."), "status"); }, "status"); });
  setInterval(() => { if (me.user) call("state").then((s) => { if (!s.user) { me.user = null; box.innerHTML = ""; $("#securityNow").innerHTML = ""; render(); } }).catch((h) => { me.user = null; box.innerHTML = ""; $("#securityNow").innerHTML = ""; say(t(h.message)); }); }, 20000); // hide the page after the idle sign-out, or when the server has stopped

  async function renderSecurity() {
    const s = $("#securityNow");
    try {
      const r = await call("security"), stat = (n, a) => `<div class="card"><div class="big">${n}</div>${E(t(a))}</div>`;
      s.innerHTML = `<div class="stats">${stat(r.customers, "customers kept")}${stat(r.users, "people with a password")}${stat(r.wrong_passwords, "wrong passwords in 30 days")}${stat(r.due, "customers to review for deletion")}</div>` +
        (r.sample ? `<section class="card"><h2>${E(t("What a thief would see"))}</h2><p>${E(t("This is how one saved name looks inside the database file:"))}</p><p><code>${E(r.sample)}…</code></p></section>` : "");
    } catch { s.innerHTML = `<p class="note">${E(t("Sign in on the Customers page to see live numbers."))}</p>`; }
  }
  return { render: () => run(render), renderSecurity };
}
