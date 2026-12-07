// Vercel Serverless Function: every /api/* request is rewritten here (vercel.json) and handled by the
// compiled NestJS app in Backend/dist. The app instance and its MongoDB connection are reused while warm.
module.exports = require('../Backend/dist/serverless.js').default;
