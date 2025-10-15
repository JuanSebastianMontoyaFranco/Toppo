const db = require('../models');
const productsFunctions = require('../functions/product');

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


async function getProducts({ userId, channel, state, page, limit, search, productType, status, priceListId, sortByTags }) {
    try {
        // Obtener la lista de precios por defecto
        const defaultPriceList = priceListId
            ? await db.price_list.findOne({
                where: { user_id: userId, id: priceListId },
            })
            : await db.price_list.findOne({
                where: { user_id: userId, default: true },
            });

        if (!defaultPriceList) {
            throw new Error("No se encontró una lista de precios por defecto.");
        }

        // Obtener la última sincronización del usuario en la tabla sync_log
        const lastSync = await db.sync_log.findOne({
            where: { user_id: userId },
            order: [['createdAt', 'DESC']],
        });

        const lastSyncDate = lastSync ? lastSync.createdAt : null;

        const whereConditions = {
            user_id: userId,
        };

        // Agregar filtros opcionales
        if (search) {
            whereConditions[db.Sequelize.Op.or] = [
                { title: { [db.Sequelize.Op.like]: `%${search}%` } }
            ];
        }

        if (productType) {
            whereConditions.product_type = productType;
        }

        if (status) {
            whereConditions.status = status;
        }

        const includeConditions = [
            {
                model: db.variant,
                include: [
                    {
                        model: db.price,
                        include: [
                            {
                                model: db.price_list,
                                where: { id: defaultPriceList.id },
                            },
                        ],
                        required: false,
                    },
                    {
                        model: db.variant_image,
                        required: false,
                    },
                ],
            },
        ];

        if (channel) {
            //console.log('Canal:', channel);
            includeConditions.push({
                model: db.channel_product,
                where: { channel_id: channel },
                required: true,
            });
        } else {
            console.log('Canal no proporcionado.');
            includeConditions.push({
                model: db.channel_product,
                required: false,
            });
        }

        const offset = (page - 1) * limit;

        let products;
        let total = 0;  // Inicializar `total` en 0 por defecto

        if (state) {
            const changeLogWhere = {
                createdAt: { [db.Sequelize.Op.gt]: lastSyncDate },
            };

            if (state === 'inventory_quantity') {
                changeLogWhere.state = 'update';
                changeLogWhere.field = 'inventory_quantity';
            } else {
                changeLogWhere.state = state;
            }


            const allChangeLogs = await db.change_log.findAll({
                where: changeLogWhere,
                include: [
                    {
                        model: db.product,
                        where: whereConditions,
                        required: true,
                        include: includeConditions,
                    },
                ],
                order: [['product_id', 'ASC'], ['createdAt', 'DESC']],
            });

            const latestChangesByProduct = {};
            for (const log of allChangeLogs) {
                if (!latestChangesByProduct[log.product_id]) {
                    latestChangesByProduct[log.product_id] = log;
                }
            }

            const uniqueChangeLogs = Object.values(latestChangesByProduct);
            total = uniqueChangeLogs.length;

            const paginatedChangeLogs = uniqueChangeLogs.slice(offset, offset + limit);

            if (!paginatedChangeLogs || paginatedChangeLogs.length === 0) {
                return { rows: [], total: 0 };
            }

            products = paginatedChangeLogs.map(changeLog => changeLog.product);
        } else {
            // Buscar directamente en productos
            const { rows, count } = await db.product.findAndCountAll({
                where: whereConditions,
                include: includeConditions,
                limit,
                offset,
            });

            if (!rows || rows.length === 0) {
                return { rows: [], total: 0 };
            }

            products = rows;
            total = count || 0; // Asegura que total se define
        }

        const formattedProducts = products.map(product => {
            // Buscar el primer price válido para calcular discount a nivel de producto
            const firstVariantWithPrice = product.variants.find(v =>
                v.prices.some(p => p.price_list_id === defaultPriceList.id)
            );

            let discount = null;
            let tier = null;

            if (firstVariantWithPrice) {
                const defaultPrice = firstVariantWithPrice.prices.find(
                    p => p.price_list_id === defaultPriceList.id
                );
                discount = defaultPrice?.discount || null;
                tier = defaultPrice?.tier || null;
            }

            let updatedTags = product.tags || '';

            if (discount !== null && !isNaN(discount)) {
                const formattedDiscount = Math.round(discount).toString().padStart(2, '0');
                const existingTags = (product.tags || '').split(',').map(tag => tag.trim());

                // Filtrar todos los tags que NO comiencen con DTO-
                const nonDtoTags = existingTags.filter(tag => !tag.startsWith('DTO-'));

                // Agregar el nuevo DTO-tag al principio
                updatedTags = [`DTO-${formattedDiscount}`, ...nonDtoTags].join(', ');
            }

            if (tier) {
                const existingTags = updatedTags.split(',').map(tag => tag.trim());

                const hasTDiamante = existingTags.includes('T-Diamante');

                if (hasTDiamante) {
                    // Si ya tiene T-Diamante, eliminar cualquier otra T- excepto esa
                    const filteredTags = existingTags.filter(tag => !tag.startsWith('T-') || tag === 'T-Diamante');
                    updatedTags = filteredTags.join(', ');
                } else {
                    // Eliminar cualquier etiqueta T- existente y agregar la nueva T-{tier}
                    const filteredTags = existingTags.filter(tag => !tag.startsWith('T-'));
                    updatedTags = [`T-${tier}`, ...filteredTags].join(', ');
                }
            }

            if (firstVariantWithPrice) {
                const priceInfo = firstVariantWithPrice.prices.find(
                    p => p.price_list_id === defaultPriceList.id
                );

                if (priceInfo) {
                    const compareAt = parseFloat(priceInfo.compare_at_price);
                    const price = parseFloat(priceInfo.price);

                    if (
                        compareAt &&
                        !isNaN(compareAt) &&
                        compareAt > 0 &&
                        price &&
                        !isNaN(price) &&
                        compareAt > price
                    ) {
                        const existingTags = updatedTags.split(',').map(tag => tag.trim());
                        const hasTieneDTO = existingTags.includes('Tiene DTO');

                        if (!hasTieneDTO) {
                            updatedTags = ['Tiene DTO', ...existingTags].join(', ');
                        }
                    }
                }
            }


            const variants = product.variants.map(variant => {
                const defaultPrice = variant.prices.find(
                    price => price.price_list_id === defaultPriceList.id
                );

                const variantDiscount = defaultPrice ? defaultPrice.discount : null;
                const variantTags = variantDiscount ? `LP-${variantDiscount}, ${product.tags}` : product.tags;

                return {
                    variant_id: variant.id,
                    sku: variant.sku,
                    title: variant.title,
                    variant_1: variant.variant_1,
                    option_1: variant.option_1,
                    variant_2: variant.variant_2,
                    option_2: variant.option_2,
                    variant_3: variant.variant_3,
                    option_3: variant.option_3,
                    barcode: variant.barcode,
                    requires_shipping: variant.requires_shipping,
                    inventory_policy: variant.inventory_policy,
                    inventory_management: variant.inventory_management,
                    inventory_quantity: variant.inventory_quantity,
                    fullfillment_service: variant.fullfillment_service,
                    taxable: variant.taxable,
                    tax_percentage: variant.tax_percentage,
                    weight: variant.weight,
                    weight_unit: variant.weight_unit,
                    images: variant.variant_images.map(image => image.image_url),
                    price: defaultPrice ? defaultPrice.price : null,
                    compare_at_price: defaultPrice ? defaultPrice.compare_at_price : null,
                    currency: defaultPrice ? defaultPrice.currency : null,
                    cost: defaultPrice ? defaultPrice.cost : null,
                    discount: variantDiscount,
                };
            });

            const channelProduct = product.channel_products?.find(cp => cp.channel_id === channel);
            const ecommerceId = parseInt(channelProduct?.ecommerce_id) || null;
            const ecommerceId2 = channelProduct?.ecommerce_id_2 ? parseInt(channelProduct.ecommerce_id_2) : null;

            return {
                id: product.id,
                ecommerce_id: ecommerceId,
                ...(ecommerceId2 !== null && { ecommerce_id_2: ecommerceId2 }),
                title: product.title,
                description: product.description,
                vendor: product.vendor,
                product_type: product.product_type,
                template: product.template,
                tags: updatedTags, // ✅ Aquí se usa el que tiene el discount
                status: product.status,
                variants: variants,
            };
        });

        if (sortByTags) {
            formattedProducts.sort((a, b) => {
                const getDtoValue = (tags) => {
                    const match = tags?.match(/DTO-(\d+)/);
                    return match ? parseInt(match[1], 10) : Infinity;
                };
                return getDtoValue(a.tags) - getDtoValue(b.tags);
            });
        }

        formattedProducts.forEach((product, index) => {
            if (state === 'create') {
                formattedProducts[index].state = 'create';
            } else if (state === 'update') {
                formattedProducts[index].state = 'update';
            } else if (state === 'inventory_quantity') {
                formattedProducts[index].state = 'inventory_quantity';
            }
        });


        return { rows: formattedProducts, total: total };
    } catch (error) {
        console.error('Error al obtener productos:', error);
        throw error;
    }
}

exports.list = async (req, res) => {
    const userId = req.params.user_id; // Usar query en lugar de params
    const channel = parseInt(req.query.channel) || null;
    const state = req.query.state || null;
    const page = parseInt(req.query.page, 10) || 1; // Página predeterminada
    const limit = parseInt(req.query.limit, 10) || 10; // Límite predeterminado
    const search = req.query.search || null;
    const productType = req.query.product_type || null;
    const status = req.query.status || null;
    const priceListId = req.query.price_list_id || null;
    const sortByTags = req.query.sort_by_tags || null;

    try {
        const result = await getProducts({ userId, channel, state, page, limit, search, productType, status, priceListId, sortByTags });
        return res.status(200).json(result);
    } catch (error) {
        console.error('Error al listar productos:', error.message);
        return res.status(500).json({ message: 'Hubo un error al listar los productos.' });
    }
};

exports.listByClient = async (req, res) => {
    const clientId = req.params.client_id;
    const channel = parseInt(req.query.channel) || null;
    const state = req.query.state || null;
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const search = req.query.search || null;
    const productType = req.query.product_type || null;
    const status = req.query.status || null;
    const sortByTags = req.query.sort_by_tags || null;

    try {
        // Buscar cliente y su price_list_id
        const client = await db.client.findOne({ where: { id: clientId } });

        if (!client) {
            return res.status(404).json({ message: 'Cliente no encontrado.' });
        }

        if (!client.price_list_id) {
            return res.status(400).json({ message: 'Este cliente no tiene una lista de precios asociada.' });
        }

        const result = await getProducts({
            userId: client.user_id,
            channel,
            state,
            page,
            limit,
            search,
            productType,
            status,
            priceListId: client.price_list_id,
            sortByTags
        });

        return res.status(200).json(result);
    } catch (error) {
        console.error('Error al listar productos por cliente:', error.message);
        return res.status(500).json({ message: 'Error al listar productos por cliente.' });
    }
};


async function getInventoryChanges({ userId }) {
    try {
        // Última sincronización del usuario
        const lastSync = await db.sync_log.findOne({
            where: { user_id: userId },
            order: [['createdAt', 'DESC']],
        });

        const lastSyncDate = lastSync ? lastSync.createdAt : null;

        // Ubicación por defecto
        const defaultLocation = await db.location.findOne({
            where: {
                user_id: userId,
                default: true,
            },
        });

        if (!defaultLocation) {
            throw new Error("No se encontró una ubicación por defecto para este usuario.");
        }

        const locationId = defaultLocation.shopify_id;
        const locationId2 = defaultLocation.shopify_id_2 || null;

        // Buscar todos los logs después de la última sincronización
        const allInventoryChanges = await db.change_log.findAll({
            where: {
                state: 'update',
                field: 'inventory_quantity',
                createdAt: { [db.Sequelize.Op.gt]: lastSyncDate },
            },
            include: [
                {
                    model: db.product,
                    required: true,
                    where: { user_id: userId },
                    include: [
                        {
                            model: db.variant,
                            required: true,
                        }
                    ],
                },
            ],
            order: [['createdAt', 'DESC']],
        });

        // Tomar solo el último cambio por producto
        const seenProductIds = new Set();
        const inventoryUpdates = [];

        for (const log of allInventoryChanges) {
            const productId = log.product.id;

            if (!seenProductIds.has(productId)) {
                seenProductIds.add(productId);

                for (const variant of log.product.variants) {
                    inventoryUpdates.push({
                        inventory_item_id: variant.inventory_item_shopify_id,
                        inventory_item_id_2: variant.inventory_item_shopify_id_2,
                        location_id: locationId,
                        location_id_2: locationId2,
                        available: variant.inventory_quantity,
                    });
                }
            }
        }

        return inventoryUpdates;
    } catch (error) {
        console.error('Error al obtener cambios de inventario:', error);
        throw error;
    }
}


exports.listInventoryChanges = async (req, res) => {
    const userId = req.params.user_id;

    try {
        const changes = await getInventoryChanges({ userId });
        return res.status(200).json(changes);
    } catch (error) {
        return res.status(500).json({ message: 'Hubo un error al obtener cambios de inventario.' });
    }
};


exports.updateInventory = async (req, res) => {
    try {
        const productData = req.body;

        if (!Array.isArray(productData.variants)) {
            return res.status(400).send({ message: 'No hay variantes en el producto recibido.' });
        }

        const productEcommerceId = productData.id;

        // Buscar el producto en channel_product por ecommerce_id o ecommerce_id_2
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
            return res.status(404).send({ message: 'Producto no encontrado en la base de datos.' });
        }

        const product = await db.product.findOne({
            where: { id: channelProduct.product_id }
        });

        if (!product) {
            console.log(`Producto con ID ${channelProduct.product_id} no encontrado en la tabla product.`);
            return res.status(404).send({ message: 'Producto no encontrado en tabla product.' });
        }

        for (const variant of productData.variants) {
            const variantId = variant.id;
            const newQuantity = parseInt(variant.inventory_quantity, 10);

            const existingVariant = await db.variant.findOne({
                where: {
                    product_id: product.id,
                    variant_shopify_id: variantId
                }
            });

            if (!existingVariant) {
                console.log(`Variante con ID Shopify ${variantId} no encontrada en producto ${product.id}`);
                continue;
            }

            const oldInventory = existingVariant.inventory_quantity || 0;

            if (oldInventory !== newQuantity) {
                await db.change_log.create({
                    product_id: product.id,
                    variant_id: existingVariant.id,
                    field: 'inventory_quantity',
                    oldValue: oldInventory,
                    newValue: newQuantity,
                    state: 'update',
                });

                await existingVariant.update({
                    inventory_quantity: newQuantity
                });

                console.log(`Inventario actualizado: ${oldInventory} -> ${newQuantity} para SKU ${existingVariant.sku}`);
            }
        }

        return res.status(200).send({
            message: 'Inventario actualizado con datos de las variantes del producto.',
        });

    } catch (error) {
        console.error('Error al actualizar el inventario:', error);
        return res.status(500).send({
            message: 'Hubo un error al actualizar el inventario.',
            error: error.message,
        });
    }
};


exports.detail = async (req, res, next) => {
    const userId = req.params.user_id;
    const product_id = req.query.product_id;

    try {
        const product = await db.product.findAndCountAll({
            where: { user_id: userId, id: product_id },
            include: [{
                model: db.variant,
                include: [
                    {
                        model: db.price,
                        include: [
                            {
                                model: db.price_list,
                            },
                        ],
                        required: false,
                    },
                    {
                        model: db.variant_image,
                        required: false,
                    },
                ],
            }],
        });

        if (product.count > 0) {
            const rows = product.rows.map(prod => {
                const newVariants = prod.variants.map(variant => {
                    const price = variant.prices.length > 0 ? variant.prices[0] : null;

                    return {
                        ...variant.toJSON(),
                        prices: variant.prices, // ✅ conservar el array completo de precios
                    };

                });

                return {
                    ...prod.toJSON(),
                    variants: newVariants,
                };
            });

            return res.status(200).json({
                rows,
                total: product.count
            });
        } else {
            return res.status(200).send({
                rows: [],
                total: 0,
                error: 'No hay registros en el sistema.'
            });
        }
    } catch (error) {
        console.error('Error en detail:', error);
        res.status(500).send({
            error: '¡Error en el servidor!'
        });
        next(error);
    }
};


async function getCatalog({ priceListId, page, limit, search, productType, status }) {
    try {
        // Obtener la lista de precios específica
        const priceList = await db.price_list.findOne({
            where: { id: priceListId },
        });

        if (!priceList) {
            throw new Error("No se encontró una lista de precios.");
        }

        const whereConditions = {};

        // Agregar filtros opcionales
        if (search) {
            whereConditions[db.Sequelize.Op.or] = [
                { title: { [db.Sequelize.Op.like]: `%${search}%` } }
            ];
        }

        if (productType) {
            whereConditions.product_type = productType;
        }

        if (status) {
            whereConditions.status = status;
        }

        const offset = (page - 1) * limit;

        // Buscar productos con sus variantes y precios asociados a la lista de precios
        const { rows: products, count: total } = await db.product.findAndCountAll({
            where: whereConditions,
            include: [
                {
                    model: db.variant,
                    required: true,
                    include: [
                        {
                            model: db.price,
                            required: true,
                            where: { price_list_id: priceList.id },
                        },
                        {
                            model: db.variant_image,
                            required: false,
                        },
                    ],
                },
            ],

            limit,
            offset,
        });

        if (!products.length) {
            return { rows: [], total: 0 };
        }

        const formattedProducts = products.map(product => ({
            id: product.id,
            title: product.title,
            description: product.description,
            vendor: product.vendor,
            product_type: product.product_type,
            template: product.template,
            tags: product.tags,
            status: product.status,
            variants: product.variants.map(variant => {
                const defaultPrice = variant.prices.length > 0 ? variant.prices[0] : null;
                return {
                    variant_id: variant.id,
                    sku: variant.sku,
                    title: variant.title,
                    variant_1: variant.variant_1,
                    option_1: variant.option_1,
                    variant_2: variant.variant_2,
                    option_2: variant.option_2,
                    variant_3: variant.variant_3,
                    option_3: variant.option_3,
                    barcode: variant.barcode,
                    requires_shipping: variant.requires_shipping,
                    inventory_policy: variant.inventory_policy,
                    inventory_management: variant.inventory_management,
                    inventory_quantity: variant.inventory_quantity,
                    fullfillment_service: variant.fullfillment_service,
                    taxable: variant.taxable,
                    tax_percentage: variant.tax_percentage,
                    weight: variant.weight,
                    weight_unit: variant.weight_unit,
                    images: variant.variant_images.map(image => image.image_url),
                    price: defaultPrice ? defaultPrice.price : null,
                    compare_at_price: defaultPrice ? defaultPrice.compare_at_price : null,
                };
            }),
        }));

        return { rows: formattedProducts, total };
    } catch (error) {
        console.error("Error al obtener productos:", error);
        throw error;
    }
}

// Express handler
exports.update = async (req, res) => {
    const user_id = req.params.user_id;
    const { product, variants, prices } = req.body;

    const t = await db.sequelize.transaction();

    try {
        await db.product.update({
            title: product.title,
            description: product.description,
            vendor: product.vendor,
            product_type: product.product_type,
            status: product.status,
        }, {
            where: { id: product.id, user_id },
            transaction: t,
        });

        for (const variant of variants) {
            const existingVariant = await db.variant.findOne({
                where: { id: variant.id, user_id },
                transaction: t,
            });

            if (!existingVariant) {
                throw new Error(`Variante con ID ${variant.id} no encontrada.`);
            }

            if (existingVariant.inventory_quantity !== variant.inventory_quantity) {
                await db.change_log.create({
                    product_id: existingVariant.product_id,
                    variant_id: existingVariant.id,
                    field: 'inventory_quantity',
                    oldValue: existingVariant.inventory_quantity,
                    newValue: variant.inventory_quantity,
                    state: 'update',
                }, { transaction: t });
            }

            await db.variant.update({
                sku: variant.sku,
                inventory_quantity: variant.inventory_quantity,
                weight: variant.weight,
                weight_unit: variant.weight_unit,
            }, {
                where: { id: variant.id, user_id },
                transaction: t,
            });
        }

        for (const price of prices) {
            await db.price.update({
                price: price.price,
                compare_at_price: price.compare_at_price,
            }, {
                where: { id: price.id },
                transaction: t,
            });
        }

        await t.commit();
        res.status(200).json({ message: "Producto actualizado correctamente." });
    } catch (error) {
        await t.rollback();
        console.error("Error al actualizar producto:", error);
        res.status(500).json({ message: "Error al actualizar producto.", error: error.message });
    }
};




exports.catalog = async (req, res) => {
    const priceListId = req.params.price_list_id; // Usar query en lugar de params
    const page = parseInt(req.query.page, 10) || 1; // Página predeterminada
    const limit = parseInt(req.query.limit, 10) || 10; // Límite predeterminado
    const search = req.query.search || null;
    const productType = req.query.product_type || null;
    const status = req.query.status || null;

    try {
        const result = await getCatalog({ priceListId, page, limit, search, productType, status });
        return res.status(200).json(result);
    } catch (error) {
        console.error('Error al listar productos:', error.message);
        return res.status(500).json({ message: 'Hubo un error al listar los productos.' });
    }
};

module.exports.getProducts = getProducts;
module.exports.getInventoryChanges = getInventoryChanges;
module.exports.getCatalog = getCatalog;
