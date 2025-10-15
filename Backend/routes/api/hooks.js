const router = require('express').Router();
const hookController = require('../../controllers/hookController');

router.post('/product/update', hookController.update);
router.post('/product/create', hookController.create);
router.post('/product/delete', hookController.delete);
router.post('/inventory/update', hookController.updateInventory);
router.post('/cost/update', hookController.updateCost);
router.post('/product/shopify/second/variant/update', hookController.updateVariantShopifyId2);

module.exports = router;