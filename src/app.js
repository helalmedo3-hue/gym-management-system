/* Gym management API and the screens that sit on it.
   One Express app: JSON under /api, static files for the three screens.
   Vercel serves the same app through api/index.js. */

const path = require("path");
const express = require("express");
const { ObjectId } = require("mongodb");
const { connect } = require("./db");
const {
  ValidationError,
  validateMember,
  validatePlan,
  validateMembership,
  validateCheckIn,
} = require("./validation");

const app = express();
app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

/* ---------- small helpers ---------- */

function pad(n) {
  return String(n).padStart(2, "0");
}

/* Dates are kept as plain YYYY-MM-DD strings: a membership covers calendar
   days, not instants, so string comparison is the honest comparison. */
function todayISO(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

function httpError(status, code, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, extra);
  return error;
}

/* Every id that arrives from a client is checked before it reaches the
   database, so a malformed id is a 400 with a field, not a 500. */
function toObjectId(value, field) {
  if (!ObjectId.isValid(value)) {
    throw new ValidationError({ [field]: `${field} is not a valid id.` });
  }
  return new ObjectId(value);
}

function money(value) {
  return Math.round(value * 100) / 100;
}

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

/* ---------- dashboard ---------- */

app.get("/api/stats", wrap(async (req, res) => {
  const db = await connect();
  const today = todayISO();
  const monthStart = today.slice(0, 8) + "01";
  const weekAhead = addDays(today, 7);

  const covering = { startsOn: { $lte: today }, endsOn: { $gte: today } };
  const [activeMembers, members, checkInsToday, payments, expiringSoon] = await Promise.all([
    db.collection("memberships").distinct("memberId", covering),
    db.collection("members").countDocuments({ isActive: true }),
    db.collection("checkins").countDocuments({ day: today }),
    db.collection("payments").find({ paidOn: { $gte: `${monthStart}T00:00:00.000Z` } }).toArray(),
    db.collection("memberships").countDocuments({ ...covering, endsOn: { $lte: weekAhead } }),
  ]);

  res.json({
    data: {
      activeMemberships: activeMembers.length,
      members,
      checkInsToday,
      collectedThisMonth: money(payments.reduce((sum, p) => sum + p.amount, 0)),
      expiringSoon,
    },
  });
}));

/* ---------- members ---------- */

app.get("/api/members", wrap(async (req, res) => {
  const db = await connect();
  const today = todayISO();
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

  const filter = q
    ? { $or: [{ fullName: { $regex: q, $options: "i" } }, { phone: { $regex: q, $options: "i" } }] }
    : {};

  const members = await db.collection("members").find(filter).sort({ fullName: 1 }).toArray();
  const ids = members.map((m) => m._id);
  const active = await db
    .collection("memberships")
    .find({ memberId: { $in: ids }, startsOn: { $lte: today }, endsOn: { $gte: today } })
    .toArray();

  const byMember = new Map(active.map((m) => [String(m.memberId), m]));

  res.json({
    data: members.map((m) => ({
      id: String(m._id),
      fullName: m.fullName,
      phone: m.phone,
      email: m.email || null,
      joinedOn: m.joinedOn,
      isActive: m.isActive !== false,
      activeMembership: byMember.has(String(m._id))
        ? { id: String(byMember.get(String(m._id))._id), endsOn: byMember.get(String(m._id)).endsOn }
        : null,
    })),
  });
}));

app.post("/api/members", wrap(async (req, res) => {
  const db = await connect();
  const input = validateMember(req.body || {});
  const joinedOn = input.joinedOn || todayISO();

  try {
    const result = await db.collection("members").insertOne({
      fullName: input.fullName,
      phone: input.phone,
      email: input.email || null,
      joinedOn,
      isActive: true,
      createdAt: new Date(),
    });
    res.status(201).json({ data: { id: String(result.insertedId), ...input, joinedOn } });
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, "phone_exists", "A member with this phone number already exists.", {
        fields: { phone: "This phone number is already on file." },
      });
    }
    throw error;
  }
}));

app.get("/api/members/:id", wrap(async (req, res) => {
  const db = await connect();
  const id = toObjectId(req.params.id, "id");
  const member = await db.collection("members").findOne({ _id: id });
  if (!member) throw httpError(404, "member_not_found", "No member with that id.");

  const today = todayISO();
  const [memberships, checkins, payments] = await Promise.all([
    db.collection("memberships").find({ memberId: id }).sort({ startsOn: -1 }).toArray(),
    db.collection("checkins").find({ memberId: id }).sort({ at: -1 }).limit(10).toArray(),
    db.collection("payments").find({ memberId: id }).sort({ paidOn: -1 }).toArray(),
  ]);

  const planIds = [...new Set(memberships.map((m) => String(m.planId)))];
  const plans = await db
    .collection("plans")
    .find({ _id: { $in: planIds.filter(ObjectId.isValid).map((p) => new ObjectId(p)) } })
    .toArray();
  const planName = new Map(plans.map((p) => [String(p._id), p.name]));

  const active = memberships.find((m) => m.startsOn <= today && today <= m.endsOn) || null;

  res.json({
    data: {
      id: String(member._id),
      fullName: member.fullName,
      phone: member.phone,
      email: member.email || null,
      joinedOn: member.joinedOn,
      activeMembership: active
        ? { id: String(active._id), planName: planName.get(String(active.planId)) || "Plan", startsOn: active.startsOn, endsOn: active.endsOn }
        : null,
      memberships: memberships.map((m) => ({
        id: String(m._id),
        planName: planName.get(String(m.planId)) || "Plan",
        startsOn: m.startsOn,
        endsOn: m.endsOn,
        pricePaid: m.pricePaid,
      })),
      checkins: checkins.map((c) => ({ id: String(c._id), at: c.at })),
      payments: payments.map((p) => ({ id: String(p._id), amount: p.amount, method: p.method, paidOn: p.paidOn })),
    },
  });
}));

/* Starting a membership: the dates are checked against the memberships the
   member already holds, and the payment row is written in the same request, so
   a membership can never exist without the money that bought it. */
app.post("/api/members/:id/memberships", wrap(async (req, res) => {
  const db = await connect();
  const memberId = toObjectId(req.params.id, "id");
  const input = validateMembership(req.body || {});

  const member = await db.collection("members").findOne({ _id: memberId });
  if (!member) throw httpError(404, "member_not_found", "No member with that id.");

  const planId = toObjectId(input.planId, "planId");
  const plan = await db.collection("plans").findOne({ _id: planId, isActive: true });
  if (!plan) throw httpError(404, "plan_not_found", "No active plan with that id.");

  const startsOn = input.startsOn || todayISO();
  const endsOn = addDays(startsOn, plan.durationDays);

  const clash = await db.collection("memberships").findOne({
    memberId,
    startsOn: { $lte: endsOn },
    endsOn: { $gte: startsOn },
  });

  if (clash) {
    throw httpError(
      409,
      "membership_overlap",
      `This member already has a membership that overlaps those dates (${clash.startsOn} to ${clash.endsOn}).`,
      { fields: { startsOn: "These dates overlap an existing membership." } }
    );
  }

  const membership = {
    memberId,
    planId,
    startsOn,
    endsOn,
    pricePaid: money(plan.price),
    createdAt: new Date(),
  };

  const inserted = await db.collection("memberships").insertOne(membership);

  try {
    const payment = {
      membershipId: inserted.insertedId,
      memberId,
      amount: money(plan.price),
      method: input.method || "cash",
      paidOn: new Date().toISOString(),
    };
    const paid = await db.collection("payments").insertOne(payment);
    res.status(201).json({
      data: {
        membership: { id: String(inserted.insertedId), planName: plan.name, startsOn, endsOn, pricePaid: money(plan.price) },
        payment: { id: String(paid.insertedId), amount: payment.amount, method: payment.method },
      },
    });
  } catch (error) {
    /* No payment row, no membership: undo the membership so the two never drift apart. */
    await db.collection("memberships").deleteOne({ _id: inserted.insertedId });
    throw error;
  }
}));

/* ---------- plans ---------- */

app.get("/api/plans", wrap(async (req, res) => {
  const db = await connect();
  const plans = await db.collection("plans").find({}).sort({ durationDays: 1 }).toArray();
  const sold = await db.collection("memberships").aggregate([{ $group: { _id: "$planId", count: { $sum: 1 } } }]).toArray();
  const soldBy = new Map(sold.map((s) => [String(s._id), s.count]));

  res.json({
    data: plans.map((p) => ({
      id: String(p._id),
      name: p.name,
      durationDays: p.durationDays,
      price: p.price,
      isActive: p.isActive !== false,
      sold: soldBy.get(String(p._id)) || 0,
    })),
  });
}));

app.post("/api/plans", wrap(async (req, res) => {
  const db = await connect();
  const input = validatePlan(req.body || {});
  const result = await db.collection("plans").insertOne({ ...input, isActive: true, createdAt: new Date() });
  res.status(201).json({ data: { id: String(result.insertedId), ...input, isActive: true } });
}));

/* ---------- check-ins ---------- */

app.get("/api/checkins", wrap(async (req, res) => {
  const db = await connect();
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const checkins = await db.collection("checkins").find({}).sort({ at: -1 }).limit(limit).toArray();
  const ids = [...new Set(checkins.map((c) => String(c.memberId)))].filter(ObjectId.isValid).map((i) => new ObjectId(i));
  const members = await db.collection("members").find({ _id: { $in: ids } }).toArray();
  const name = new Map(members.map((m) => [String(m._id), m.fullName]));

  res.json({
    data: checkins.map((c) => ({
      id: String(c._id),
      memberId: String(c.memberId),
      memberName: name.get(String(c.memberId)) || "Removed member",
      at: c.at,
    })),
  });
}));

/* A check-in is the gym's one hard gate: it needs a membership that covers
   today, and the unique index on (memberId, day) is what stops a second entry
   on the same day even if two requests arrive at once. */
app.post("/api/checkins", wrap(async (req, res) => {
  const db = await connect();
  const input = validateCheckIn(req.body || {});
  const memberId = toObjectId(input.memberId, "memberId");

  const member = await db.collection("members").findOne({ _id: memberId });
  if (!member) throw httpError(404, "member_not_found", "No member with that id.");
  if (member.isActive === false) throw httpError(409, "member_inactive", "This member is not active.");

  const today = todayISO();
  const membership = await db
    .collection("memberships")
    .findOne({ memberId, startsOn: { $lte: today }, endsOn: { $gte: today } });

  if (!membership) {
    throw httpError(409, "no_active_membership", `${member.fullName} has no membership that covers today.`);
  }

  try {
    const result = await db.collection("checkins").insertOne({
      memberId,
      membershipId: membership._id,
      day: today,
      at: new Date(),
    });
    res.status(201).json({
      data: {
        id: String(result.insertedId),
        memberName: member.fullName,
        validTo: membership.endsOn,
        at: new Date().toISOString(),
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, "already_checked_in", `${member.fullName} is already checked in today.`);
    }
    throw error;
  }
}));

/* ---------- errors ---------- */

app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) return next(httpError(404, "not_found", "No such endpoint."));
  next();
});

app.use((error, req, res, next) => {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    error: {
      code: error.code || "internal_error",
      message: status >= 500 ? "Something went wrong on the server." : error.message,
      ...(error.fields ? { fields: error.fields } : {}),
    },
  });
});

module.exports = { app };
