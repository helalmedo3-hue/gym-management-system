/* Local entry point: a plain Node HTTP server.
   Vercel uses api/index.js instead; both share src/app.js. */
const { app } = require("./app");

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Gym API listening on http://localhost:${port}`);
});
