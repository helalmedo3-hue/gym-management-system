/* Input validation.
   Every endpoint validates before it touches the database and answers with a
   400 and a per-field message when something is wrong. Keeping the rules in
   one file is what makes the error responses consistent. */

const PAYMENT_METHODS = ["cash", "card", "transfer"];

class ValidationError extends Error {
  constructor(fields) {
    super("Validation failed");
    this.status = 400;
    this.code = "validation_failed";
    this.fields = fields;
  }
}

function isNonEmptyString(value, min = 1, max = 200) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function isIsoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

function validateMember(body) {
  const fields = {};
  const out = {};

  if (!isNonEmptyString(body.fullName, 2, 80)) fields.fullName = "Name must be 2 to 80 characters.";
  else out.fullName = body.fullName.trim();

  if (!isNonEmptyString(body.phone, 7, 20) || !/^[0-9+\-\s]+$/.test(body.phone.trim()))
    fields.phone = "Phone must be 7 to 20 characters: digits, spaces, + or -.";
  else out.phone = body.phone.trim();

  if (body.email !== undefined && body.email !== "") {
    if (!isNonEmptyString(body.email, 5, 120) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email.trim()))
      fields.email = "Email must look like name@example.com.";
    else out.email = body.email.trim();
  }

  if (body.joinedOn !== undefined && body.joinedOn !== "") {
    if (!isIsoDate(body.joinedOn)) fields.joinedOn = "Joined date must be YYYY-MM-DD.";
    else out.joinedOn = body.joinedOn;
  }

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return out;
}

function validatePlan(body) {
  const fields = {};
  const out = {};

  if (!isNonEmptyString(body.name, 2, 60)) fields.name = "Plan name must be 2 to 60 characters.";
  else out.name = body.name.trim();

  if (!Number.isInteger(body.durationDays) || body.durationDays < 1 || body.durationDays > 3650)
    fields.durationDays = "Length must be a whole number of days between 1 and 3650.";
  else out.durationDays = body.durationDays;

  if (typeof body.price !== "number" || !Number.isFinite(body.price) || body.price < 0 || body.price > 100000)
    fields.price = "Price must be a number between 0 and 100000.";
  else out.price = Math.round(body.price * 100) / 100;

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return out;
}

function validateMembership(body) {
  const fields = {};
  const out = {};

  if (!isNonEmptyString(body.planId, 6, 40)) fields.planId = "Pick a plan.";
  else out.planId = body.planId;

  if (body.startsOn !== undefined && body.startsOn !== "") {
    if (!isIsoDate(body.startsOn)) fields.startsOn = "Start date must be YYYY-MM-DD.";
    else out.startsOn = body.startsOn;
  }

  if (body.method !== undefined) {
    if (!PAYMENT_METHODS.includes(body.method)) fields.method = `Method must be one of: ${PAYMENT_METHODS.join(", ")}.`;
    else out.method = body.method;
  }

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return out;
}

function validateCheckIn(body) {
  const fields = {};
  const out = {};

  if (!isNonEmptyString(body.memberId, 6, 40)) fields.memberId = "Pick a member.";
  else out.memberId = body.memberId;

  if (Object.keys(fields).length) throw new ValidationError(fields);
  return out;
}

module.exports = { ValidationError, validateMember, validatePlan, validateMembership, validateCheckIn, PAYMENT_METHODS };
