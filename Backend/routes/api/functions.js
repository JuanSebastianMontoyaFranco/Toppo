const router = require('express').Router();
const functionController = require('../../controllers/functionsController');

router.post('/encrypt', functionController.encrypt);

module.exports = router;