const router = require('express').Router();
const productController = require('../../controllers/productController');

router.post('/create', productController.create);
router.put('/update/user/:user_id', productController.update);
router.get('/list/user/:user_id', productController.list);
router.get('/list/client/:client_id', productController.listByClient);
router.get('/list/inventory/user/:user_id', productController.listInventoryChanges);
router.post('/inventory/update', productController.updateInventory);
router.get('/detail/user/:user_id', productController.detail);
router.get('/catalog/list/pricelist/:price_list_id', productController.catalog);

module.exports = router;