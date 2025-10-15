const router = require('express').Router();
const importController = require('../../controllers/importController');

router.post('/histoweb/user/:user_id', importController.importHistoweb);
router.post('/histoweb/excel/user/:user_id', importController.exportToExcel);
router.post('/serpi/user/:user_id', importController.importSerpi);
router.post('/shopify/user/:user_id', importController.importShopify);
router.post('/shopify/second/user/:user_id', importController.importShopifySecond);
router.post('/shopify/cost/user/:user_id', importController.costImport);
router.post('/shopify/inventory/user/:user_id', importController.updateInventoryByLocation);
router.put('/shopify/update/user/:user_id', importController.updateVariantImages);
router.post('/shopify/force', importController.forceUpdateLog);
router.post('/shopify/variant/:user_id', importController.syncInventoryItemIdsFromShopify);
router.post('/shopify/update/status/:user_id', importController.updateStatus);

module.exports = router;