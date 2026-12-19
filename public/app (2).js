/* The screens: four views over the REST API.
   No framework, no build step. Every list is one GET, every form is one POST,
   and the server's error body is shown as it comes back. */

const $ = (selector) => document.querySelector(selector);
const banner = $("#banner");
let plans = [];
let members = [];

/* ---------- talking to the API ---------- */

async function api(path, options = {}) {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error((body && body.error && body.error.message) || `Request failed (${response.status})`);
    error.fields = (body && body.error && body.error.fields) || null;
    error.code = body && body.error && body.error.code;
    throw error;
  }
  return body;
}

function showError(error) {
  banner.hidden = false;
  banner.dataset.kind = "error";
  const fields = error.fields
    ? "<ul>" + Object.entries(error.fields).map(([field, message]) => `<li><strong>${field}</strong>: ${message}</li>`).join("") + "</ul>"
    : "";
  banner.innerHTML = `<strong>${error.message}</strong>${fields}`;
}

function showOk(message) {
  banner.hidden = false;
  banner.dataset.kind = "ok";
  banner.textContent = message;
  setTimeout(() => { banner.hidden = true; }, 4000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function money(value) {
  return Number(value).toFixed(2);
}

function when(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ---------- views ---------- */

const views = ["dashboard", "members", "member", "plans", "checkins"];

function show(view) {
  views.forEach((name) => { $(`#view-${name}`).hidden = name !== view; });
  document.querySelectorAll(".tab").forEach((tab) => {
    const target = tab.dataset.view;
    tab.classList.toggle("is-on", target === view || (view === "member" && target === "members"));
  });
}

/* ---------- dashboard ---------- */

async function loadDashboard() {
  try {
    const [{ data: stats }, { data: checkins }, { data: planList }] = await Promise.all([
      api("/api/stats"),
      api("/api/checkins?limit=8"),
      api("/api/plans"),
    ]);

    $("#stats").innerHTML = [
      [stats.activeMemberships, "active memberships", ""],
      [stats.members, "members on file", ""],
      [stats.checkInsToday, "check-ins today", ""],
      [money(stats.collectedThisMonth), "collected this month", ""],
      [stats.expiringSoon, "expiring within 7 days", "warn"],
    ].map(([n, label, kind]) => `<div class="stat ${kind}"><span class="n">${n}</span><span class="l">${label}</span></div>`).join("");

    $("#dash-checkins").innerHTML = checkins.length
      ? `<table><thead><tr><th>Member</th><th>When</th></tr></thead><tbody>${checkins
          .map((c) => `<tr><td>${escapeHtml(c.memberName)}</td><td class="mono">${when(c.at)}</td></tr>`)
          .join("")}</tbody></table>`
      : `<p class="muted">No check-ins yet.</p>`;

    $("#dash-plans").innerHTML = `<table><thead><tr><th>Plan</th><th>Days</th><th>Price</th></tr></thead><tbody>${planList
      .map((p) => `<tr><td>${escapeHtml(p.name)}</td><td class="mono">${p.durationDays}</td><td class="mono">${money(p.price)}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch (error) {
    showError(error);
  }
}

/* ---------- members ---------- */

async function loadMembers(query = "") {
  try {
    const { data } = await api(`/api/members${query ? `?q=${encodeURIComponent(query)}` : ""}`);
    members = data;

    $("#members-list").innerHTML = data.length
      ? `<table><thead><tr><th>Name</th><th class="hide-sm">Phone</th><th class="hide-sm">Joined</th><th>Membership</th><th></th></tr></thead><tbody>${data
          .map(
            (m) => `<tr>
              <td>${escapeHtml(m.fullName)}</td>
              <td class="mono hide-sm">${escapeHtml(m.phone)}</td>
              <td class="mono hide-sm">${m.joinedOn}</td>
              <td>${m.activeMembership ? `<span class="pill good">Active to ${m.activeMembership.endsOn}</span>` : `<span class="pill off">No active plan</span>`}</td>
              <td><button class="btn ghost small" data-member="${m.id}">Open</button></td>
            </tr>`
          )
          .join("")}</tbody></table>`
      : `<p class="muted">No members match.</p>`;

    $("#checkin-member").innerHTML = data
      .map((m) => `<option value="${m.id}">${escapeHtml(m.fullName)}${m.activeMembership ? "" : " · no active plan"}</option>`)
      .join("");
  } catch (error) {
    showError(error);
  }
}

async function loadMember(id) {
  try {
    const [{ data: member }, { data: planList }] = await Promise.all([api(`/api/members/${id}`), api("/api/plans")]);
    plans = planList;
    show("member");

    const active = member.activeMembership;
    $("#member-detail").innerHTML = `
      <h1>${escapeHtml(member.fullName)}</h1>
      <p class="lede mono">${escapeHtml(member.phone)}${member.email ? " · " + escapeHtml(member.email) : ""} · joined ${member.joinedOn}</p>
      <div class="banner" data-kind="${active ? "ok" : "error"}" style="display:block">
        ${active ? `Active membership: ${escapeHtml(active.planName)}, until ${active.endsOn}.` : "No active membership right now."}
      </div>

      <div class="cols">
        <div class="card">
          <h2>Start a membership</h2>
          <form class="form" id="form-membership">
            <label>Plan
              <select name="planId">${plans
                .filter((p) => p.isActive)
                .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} · ${p.durationDays} days · ${money(p.price)}</option>`)
                .join("")}</select>
            </label>
            <label>Starts on <input type="date" name="startsOn" value="${new Date().toISOString().slice(0, 10)}" /></label>
            <label>Paid by
              <select name="method"><option value="cash">Cash</option><option value="card">Card</option><option value="transfer">Transfer</option></select>
            </label>
            <div class="actions"><button class="btn" type="submit">Start membership</button></div>
          </form>
        </div>
        <div class="card">
          <h2>Membership history</h2>
          ${member.memberships.length
            ? `<table><thead><tr><th>Plan</th><th>From</th><th>To</th><th>Paid</th></tr></thead><tbody>${member.memberships
                .map((m) => `<tr><td>${escapeHtml(m.planName)}</td><td class="mono">${m.startsOn}</td><td class="mono">${m.endsOn}</td><td class="mono">${money(m.pricePaid)}</td></tr>`)
                .join("")}</tbody></table>`
            : `<p class="muted">No memberships yet.</p>`}
        </div>
      </div>

      <div class="cols">
        <div class="card">
          <h2>Payments</h2>
          ${member.payments.length
            ? `<table><thead><tr><th>Date</th><th>Amount</th><th>Method</th></tr></thead><tbody>${member.payments
                .map((p) => `<tr><td class="mono">${when(p.paidOn).slice(0, 10)}</td><td class="mono">${money(p.amount)}</td><td>${escapeHtml(p.method)}</td></tr>`)
                .join("")}</tbody></table>`
            : `<p class="muted">Nothing collected yet.</p>`}
        </div>
        <div class="card">
          <h2>Check-ins</h2>
          ${member.checkins.length
            ? `<table><thead><tr><th>When</th></tr></thead><tbody>${member.checkins
                .map((c) => `<tr><td class="mono">${when(c.at)}</td></tr>`)
                .join("")}</tbody></table>`
            : `<p class="muted">Never checked in.</p>`}
        </div>
      </div>`;

    $("#form-membership").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.target);
      try {
        const { data } = await api(`/api/members/${id}/memberships`, {
          method: "POST",
          body: JSON.stringify({
            planId: form.get("planId"),
            startsOn: form.get("startsOn"),
            method: form.get("method"),
          }),
        });
        showOk(`${data.membership.planName} membership started, ${data.membership.startsOn} to ${data.membership.endsOn}.`);
        await loadMember(id);
      } catch (error) {
        showError(error);
      }
    });
  } catch (error) {
    showError(error);
  }
}

/* ---------- plans ---------- */

async function loadPlans() {
  try {
    const { data } = await api("/api/plans");
    plans = data;
    $("#plans-list").innerHTML = `<table><thead><tr><th>Plan</th><th>Days</th><th>Price</th><th>Sold</th><th>Status</th></tr></thead><tbody>${data
      .map(
        (p) => `<tr>
          <td>${escapeHtml(p.name)}</td>
          <td class="mono">${p.durationDays}</td>
          <td class="mono">${money(p.price)}</td>
          <td class="mono">${p.sold}</td>
          <td><span class="pill ${p.isActive ? "good" : "off"}">${p.isActive ? "Active" : "Retired"}</span></td>
        </tr>`
      )
      .join("")}</tbody></table>`;
  } catch (error) {
    showError(error);
  }
}

/* ---------- check-ins ---------- */

async function loadCheckins() {
  try {
    const { data: checkins } = await api("/api/checkins?limit=20");
    if (!members.length) {
      const { data } = await api("/api/members");
      members = data;
      $("#checkin-member").innerHTML = data
        .map((m) => `<option value="${m.id}">${escapeHtml(m.fullName)}${m.activeMembership ? "" : " · no active plan"}</option>`)
        .join("");
    }
    $("#checkins-list").innerHTML = checkins.length
      ? `<table><thead><tr><th>Member</th><th>When</th></tr></thead><tbody>${checkins
          .map((c) => `<tr><td><a href="#" data-member="${c.memberId}">${escapeHtml(c.memberName)}</a></td><td class="mono">${when(c.at)}</td></tr>`)
          .join("")}</tbody></table>`
      : `<p class="muted">No check-ins yet.</p>`;
  } catch (error) {
    showError(error);
  }
}

/* ---------- wiring ---------- */

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", async () => {
    banner.hidden = true;
    const view = tab.dataset.view;
    show(view);
    if (view === "dashboard") await loadDashboard();
    if (view === "members") await loadMembers();
    if (view === "plans") await loadPlans();
    if (view === "checkins") await loadCheckins();
  });
});

document.addEventListener("click", async (event) => {
  const open = event.target.closest("[data-member]");
  if (!open) return;
  event.preventDefault();
  await loadMember(open.dataset.member);
});

$("#back-to-members").addEventListener("click", async () => {
  show("members");
  await loadMembers();
});

$("#toggle-add-member").addEventListener("click", () => { $("#form-member").hidden = false; });
$("#cancel-add-member").addEventListener("click", () => { $("#form-member").hidden = true; });

$("#form-member").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const { data } = await api("/api/members", {
      method: "POST",
      body: JSON.stringify({
        fullName: form.get("fullName"),
        phone: form.get("phone"),
        email: form.get("email") || undefined,
      }),
    });
    event.target.reset();
    $("#form-member").hidden = true;
    showOk(`${data.fullName} added.`);
    await loadMembers();
  } catch (error) {
    showError(error);
  }
});

$("#form-search").addEventListener("submit", async (event) => {
  event.preventDefault();
  await loadMembers(new FormData(event.target).get("q") || "");
});

$("#form-plan").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    await api("/api/plans", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"),
        durationDays: Number(form.get("durationDays")),
        price: Number(form.get("price")),
      }),
    });
    event.target.reset();
    showOk("Plan added.");
    await loadPlans();
  } catch (error) {
    showError(error);
  }
});

$("#form-checkin").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const { data } = await api("/api/checkins", { method: "POST", body: JSON.stringify({ memberId: form.get("memberId") }) });
    showOk(`${data.memberName} checked in. Membership valid to ${data.validTo}.`);
    await loadCheckins();
  } catch (error) {
    showError(error);
  }
});

loadDashboard();
