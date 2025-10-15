const router = require('express').Router();
const benefitController = require('../../controllers/benefitController');

router.get('/list/user/:user_id', benefitController.list);
//router.post('/create', sellerController.create);

module.exports = router;