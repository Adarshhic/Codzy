const express = require('express');
const aiRouter =  express.Router();
const userMiddleware = require("../middleware/userMiddleware");
const solveDoubt = require('../controllers/solveDoubt');
const aiQuota = require('../middleware/aiQuota');

aiRouter.post('/chat', userMiddleware, aiQuota, solveDoubt);

module.exports = aiRouter;