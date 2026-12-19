/* Vercel entry point: the same Express app, wrapped as a serverless handler. */
const serverless = require("serverless-http");
const { app } = require("../src/app");

module.exports = serverless(app);
