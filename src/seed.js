/* Sample data: invented members, plans, memberships, check-ins and payments.
   Only runs when the database is empty, so restarting never duplicates rows. */

const { connect } = require("./db");

function pad(n) {
  return String(n).padStart(2, "0");
}

function todayISO(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

async function seed() {
  const db = await connect();

  if (await db.collection("plans").countDocuments()) {
    console.log("Seed skipped: the database already has data.");
    return;
  }

  const today = todayISO();
  const plans = [
    { name: "Monthly", durationDays: 30, price: 450, isActive: true },
    { name: "Quarterly", durationDays: 90, price: 1200, isActive: true },
    { name: "Annual", durationDays: 365, price: 4000, isActive: true },
  ].map((p) => ({ ...p, createdAt: new Date() }));

  const planIds = (await db.collection("plans").insertMany(plans)).insertedIds;

  const members = [
    { fullName: "Sample Member One", phone: "01000000001", email: "one@example.test", joinedOn: addDays(today, -40), isActive: true },
    { fullName: "Sample Member Two", phone: "01000000002", email: null, joinedOn: addDays(today, -10), isActive: true },
    { fullName: "Sample Member Three", phone: "01000000003", email: null, joinedOn: addDays(today, -2), isActive: true },
  ].map((m) => ({ ...m, createdAt: new Date() }));

  const memberIds = (await db.collection("members").insertMany(members)).insertedIds;

  const memberships = [
    { memberId: memberIds[0], planId: planIds[1], startsOn: addDays(today, -20), endsOn: addDays(today, 70), pricePaid: 1200 },
    { memberId: memberIds[1], planId: planIds[0], startsOn: addDays(today, -45), endsOn: addDays(today, -15), pricePaid: 450 },
  ].map((m) => ({ ...m, createdAt: new Date() }));

  const membershipIds = (await db.collection("memberships").insertMany(memberships)).insertedIds;

  await db.collection("payments").insertMany([
    { membershipId: membershipIds[0], memberId: memberIds[0], amount: 1200, method: "cash", paidOn: `${addDays(today, -20)}T10:00:00.000Z` },
    { membershipId: membershipIds[1], memberId: memberIds[1], amount: 450, method: "card", paidOn: `${addDays(today, -45)}T10:00:00.000Z` },
  ]);

  await db.collection("checkins").insertMany([
    { memberId: memberIds[0], membershipId: membershipIds[0], day: addDays(today, -1), at: new Date(`${addDays(today, -1)}T17:20:00`) },
    { memberId: memberIds[0], membershipId: membershipIds[0], day: addDays(today, -2), at: new Date(`${addDays(today, -2)}T18:05:00`) },
  ]);

  console.log("Seeded: 3 plans, 3 members, 2 memberships, 2 payments, 2 check-ins.");
}

if (require.main === module) {
  seed()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = { seed };
