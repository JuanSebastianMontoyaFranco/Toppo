const db = require('../models');
const productsFunctions = require('../functions/product');
const ordersFunctions = require('../functions/order');

exports.update = async (req, res) => {
    const shopifyHeader = req.get('X-Shopify-Shop-Domain');
    const mercadolibreHeader = req.get('X-Shopify-Shop-Domain');
    const productData = req.body;

    try {
        let result;

        if (shopifyHeader) {
            result = await productsFunctions.updateShopifyProduct(productData, shopifyHeader);
        } else if (mercadolibreHeader) {
            result = await productsFunctions.updateShopifyProduct(productData, mercadolibreHeader);
        } else {
            return res.status(400).send({
                message: 'Plataforma no soportada o encabezado faltante.',
            });
        }

        console.log('Producto actualizado con éxito:', result);
        return res.status(200).send({
            message: 'Producto actualizado con éxito.',
            product: result,
        });
    } catch (error) {
        console.error('Error al crear el producto:', error);
        return res.status(500).send({
            message: 'Hubo un error al crear el producto.',
            error: error.message,
        });
    }
};

exports.delete = async (req, res) => {

    const shopifyHeader = req.get('X-Shopify-Shop-Domain');
    const mercadolibreHeader = req.get('X-Shopify-Shop-Domain');
    const productData = req.body;

    try {
        let result;

        if (shopifyHeader) {
            result = await productsFunctions.deleteShopifyProduct(productData, shopifyHeader);
        } else if (mercadolibreHeader) {
            result = await productsFunctions.deleteShopifyProduct(productData, mercadolibreHeader);
        } else {
            return res.status(400).send({
                message: 'Plataforma no soportada o encabezado faltante.',
            });
        }

        console.log('Producto actualizado con éxito:', result);
        return res.status(200).send({
            message: 'Producto actualizado con éxito.',
            product: result,
        });
    } catch (error) {
        console.error('Error al crear el producto:', error);
        return res.status(500).send({
            message: 'Hubo un error al crear el producto.',
            error: error.message,
        });
    }
};

exports.create = async (req, res) => {
    const shopifyHeader = req.get('X-Shopify-Shop-Domain');
    const mercadolibreHeader = req.get('X-Shopify-Shop-Domain');
    const productData = req.body;

    try {
        let result;

        if (shopifyHeader) {
            result = await productsFunctions.createShopifyProduct(productData, shopifyHeader);
        } else if (mercadolibreHeader) {
            result = await productsFunctions.createMercadoLibreProduct(productData, mercadolibreHeader);
        } else {
            return res.status(400).send({
                message: 'Plataforma no soportada o encabezado faltante.',
            });
        }

        console.log('Producto creado con éxito:', result);
        return res.status(200).send({
            message: 'Producto creado con éxito.',
            product: result,
        });
    } catch (error) {
        console.error('Error al crear el producto:', error);
        return res.status(500).send({
            message: 'Hubo un error al crear el producto.',
            error: error.message,
        });
    }
};


exports.updateInventory = async (req, res) => {
    try {
        if (!Array.isArray(req.body.line_items)) {
            return res.status(400).send({ message: 'No hay line_items en el cuerpo de la solicitud.' });
        }

        for (const item of req.body.line_items) {
            const productEcommerceId = item.product_id; // Mantenido como número (BIGINT)
            const variantId = item.variant_id;          // También número
            const quantityToSubtract = parseInt(item.quantity, 10);

            // 1. Buscar producto en channel_product por ecommerce_id o ecommerce_id_2
            let channelProduct = await db.channel_product.findOne({
                where: { ecommerce_id: productEcommerceId }
            });

            if (!channelProduct) {
                channelProduct = await db.channel_product.findOne({
                    where: { ecommerce_id_2: productEcommerceId }
                });
            }

            if (!channelProduct) {
                console.log(`Producto con ecommerce_id o ecommerce_id_2 ${productEcommerceId} no encontrado.`);
                continue; // Saltar al siguiente item
            }

            // 2. Buscar el producto relacionado
            const product = await db.product.findOne({
                where: { id: channelProduct.product_id }
            });

            if (!product) {
                console.log(`Producto con ID ${channelProduct.product_id} no encontrado en la tabla product.`);
                continue;
            }

            // 3. Buscar la variante correspondiente
            let existingVariant = await db.variant.findOne({
                where: {
                    product_id: product.id,
                    variant_shopify_id: variantId // También manteniendo como número si es BIGINT
                }
            });

            if (!existingVariant) {
                existingVariant = await db.variant.findOne({
                    where: {
                        product_id: product.id,
                        variant_shopify_id_2: variantId
                    }
                });
            }

            if (existingVariant) {
                const oldInventory = existingVariant.inventory_quantity || 0;
                const newInventory = oldInventory - quantityToSubtract;

                await db.change_log.create({
                    product_id: product.id,
                    variant_id: existingVariant.id,
                    field: 'inventory_quantity',
                    oldValue: oldInventory,
                    newValue: newInventory,
                    state: 'update',
                });

                await existingVariant.update({
                    inventory_quantity: newInventory
                });

                console.log(`Inventario actualizado: ${oldInventory} -> ${newInventory} para SKU ${existingVariant.sku}`);
            } else {
                console.log(`Variante con ID Shopify ${variantId} no encontrada en producto ${product.id}`);
            }
        }

        return res.status(200).send({
            message: 'Inventario actualizado restando cantidades vendidas por cada producto de la orden.',
        });

    } catch (error) {
        console.error('Error al actualizar el inventario:', error);
        return res.status(500).send({
            message: 'Hubo un error al actualizar el inventario.',
            error: error.message,
        });
    }
};

exports.updateCost = async function (req, res) {
    try {
        const inventoryItem = req.body;

        console.log('Entra en la funcion del costo');
        console.log('Body:', inventoryItem);

        if (!inventoryItem || !inventoryItem.id || !inventoryItem.cost) {
            return res.status(400).json({ error: "Faltan datos requeridos (id o cost)." });
        }

        const inventoryId = inventoryItem.id;
        const cost = parseFloat(inventoryItem.cost);

        const variant = await db.variant.findOne({
            where: { inventory_item_shopify_id: inventoryId }
        });

        if (!variant) {
            return res.status(404).json({ error: `No se encontró variant con inventory_item_shopify_id ${inventoryId}` });
        }

        const priceList = await db.price_list.findOne({
            where: { user_id: variant.user_id, default: true }
        });

        if (!priceList) {
            return res.status(404).json({ error: `No se encontró lista de precios por defecto para el usuario ${variant.user_id}` });
        }

        const price = await db.price.findOne({
            where: {
                variant_id: variant.id,
                price_list_id: priceList.id
            }
        });

        if (!price) {
            return res.status(404).json({ error: `No se encontró registro de price para variant ${variant.id}` });
        }


        const oldCost = parseFloat(Number(price.cost).toFixed(4));
        const normalizedCost = parseFloat(Number(inventoryItem.cost).toFixed(4));

        if (isNaN(oldCost) || isNaN(normalizedCost)) {
            return res.status(400).json({ error: "Costos inválidos para comparación." });
        }

        if (oldCost === normalizedCost) {
            return res.json({ message: "El costo no cambió, no se actualizó ningún dato." });
        }

        // Y luego usas `normalizedCost` en todo lo que sigue
        const compare = parseFloat(price.compare_at_price || 0);
        const tier = await productsFunctions.tierCalculate(normalizedCost, compare);

        price.cost = normalizedCost;
        price.tier = tier;
        await price.save();

        await db.change_log.create({
            product_id: variant.product_id,
            variant_id: variant.id,
            price_list_id: priceList.id,
            field: 'cost',
            oldValue: oldCost,
            newValue: cost,
            state: 'update'
        });

        return res.json({
            message: "Costo y tier actualizados exitosamente.",
            variant_id: variant.id,
            cost,
            tier
        });

    } catch (err) {
        console.error("Error:", err.message);
        return res.status(500).json({ error: "Error interno del servidor." });
    }
};


exports.updateVariantShopifyId2 = async (req, res) => {
    try {
        const productData = req.body;

        const user_id = await ordersFunctions.getUserId(null, req.headers);
        if (!user_id) {
            return res.status(400).json({ error: 'No se pudo determinar el user_id a partir del dominio.' });
        }

        console.log('🟡 JSON recibido:', JSON.stringify(productData, null, 2));
        if (!productData?.id) {
            return res.status(400).json({ error: 'El campo productData.id es obligatorio.' });
        }

        const variantSkus = (productData.variants || []).map(v => v.sku).filter(Boolean);
        if (variantSkus.length === 0) {
            return res.status(400).json({ error: 'No se encontraron SKUs válidos en productData.variants.' });
        }

        const variants = await db.variant.findAll({
            where: {
                sku: variantSkus,
            },
            include: [{
                model: db.product,
                where: { user_id }
            }]
        });

        if (variants.length === 0) {
            return res.status(404).json({ error: 'No se encontraron variantes para los SKUs y user_id especificados.' });
        }

        const productId = variants[0].product_id;

        // Actualizar ecommerce_id_2 del producto
        const channelProduct = await db.channel_product.findOne({
            where: { product_id: productId }
        });

        if (!channelProduct) {
            return res.status(404).json({ error: `No se encontró channel_product para el product_id ${productId}` });
        }

        await channelProduct.update({ ecommerce_id_2: productData.id });

        const product = await db.product.findOne({ where: { id: productId } });

        console.log('✅ Producto enlazado:', product.title);
        console.log('🔁 Enlazado ecommerce_id → ecommerce_id_2:', channelProduct.ecommerce_id, '→', productData.id);

        let updatedCount = 0;
        const updatedVariants = [];

        for (const variant of productData.variants || []) {
            const matchedVariant = variants.find(v => v.sku === variant.sku);
            if (matchedVariant) {
                await matchedVariant.update({
                    variant_shopify_id_2: variant.id,
                    inventory_item_shopify_id_2: variant.inventory_item_id,
                });

                await db.change_log.create({
                    user_id,
                    product_id: matchedVariant.product_id,
                    variant_id: matchedVariant.id,
                    price_list_id: null,
                    field: 'inventory_quantity_force',
                    oldValue: null,
                    newValue: null,
                    state: 'update',
                });

                updatedVariants.push(matchedVariant.sku);
                updatedCount++;
            }
        }

        console.log('🛠 Variantes actualizadas:', updatedVariants);

        return res.json({
            message: `${updatedCount} variantes actualizadas con variant_shopify_id_2 e inventory_item_id_2.`,
        });

    } catch (error) {
        console.error('❌ Error detallado al actualizar variant_shopify_id_2:', error);
        return res.status(500).json({
            error: 'Hubo un error al actualizar las variantes por SKU y user_id.',
            details: error.message,
        });
    }
};
