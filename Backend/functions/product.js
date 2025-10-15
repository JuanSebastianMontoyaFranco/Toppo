const db = require('../models');
const { Op } = require('sequelize'); // Asegúrate de importar Op de Sequelize

exports.createShopifyProduct = async (productData, header) => {
    let channel;
    try {
        channel = await db.channel.findOne({
            where: { name: 'shopify' }
        });

        if (!channel) throw new Error('Canal "shopify" no encontrado.');
    } catch (error) {
        console.error('Error al obtener el canal:', error.message);
        throw new Error('Hubo un error al obtener el canal.');
    }

    if (!header || !header.includes('.')) {
        throw new Error('Nombre de la tienda no válido.');
    }

    const shopName = header.split('.')[0];
    console.log('Nombre de la tienda:', shopName);

    try {
        const credential = await db.credential.findOne({
            where: {
                [Op.or]: [
                    { shopify_domain: shopName },
                    { store_domain: shopName }
                ]
            }
        });

        if (!credential) {
            throw new Error('Dominio no encontrado en las credenciales.');
        }

        const userId = credential.user_id;

        const syncParam = await db.sync_parameter.findOne({ where: { user_id: userId } });
        const checkDigital = syncParam?.check_digital === true;
        const digitalTag = syncParam?.field_digital?.toLowerCase() || null;

        const productTags = (productData.tags || '').toLowerCase().split(',').map(tag => tag.trim());
        const isDigitalProduct = checkDigital && digitalTag && productTags.includes(digitalTag);

        // Verificar si el producto ya existe por ecommerce_id
        const existingChannelProduct = await db.channel_product.findOne({
            where: {
                ecommerce_id: productData.id,
                channel_id: channel.id
            },
            include: [{ model: db.product }]
        });

        let newProduct;

        if (existingChannelProduct) {
            newProduct = existingChannelProduct.product;
            console.log(`Producto ya existente con ID interno ${newProduct.id}`);
        } else {
            // Crear el producto si no existe
            newProduct = await db.product.create({
                user_id: userId,
                title: productData.title,
                description: productData.body_html,
                vendor: productData.vendor,
                product_type: productData.product_type,
                template: productData.template_suffix,
                tags: productData.tags,
                status: productData.status
            });

            await db.channel_product.create({
                product_id: newProduct.id,
                channel_id: channel.id,
                ecommerce_id: productData.id
            });

            await db.change_log.create({
                product_id: newProduct.id,
                field: newProduct.id,
                oldValue: null,
                newValue: JSON.stringify({
                    product: {
                        title: newProduct.title,
                        product_type: newProduct.product_type,
                        vendor: newProduct.vendor,
                        tags: newProduct.tags
                    }
                }),
                state: 'create'
            });
        }

        const priceLists = await db.price_list.findAll({ where: { user_id: userId } });

        const optionNamesByPosition = {};
        if (Array.isArray(productData.options)) {
            productData.options.forEach(option => {
                optionNamesByPosition[`variant_${option.position}`] = option.name;
            });
        }

        for (const variantData of productData.variants) {
            const existingVariant = await db.variant.findOne({
                where: {
                    sku: variantData.sku,
                    product_id: newProduct.id
                }
            });

            const requiresShipping = isDigitalProduct ? false : true;
            const inventoryManagement = isDigitalProduct ? null : 'shopify';

            const variantFields = {
                user_id: userId,
                product_id: newProduct.id,
                title: variantData.title,
                variant_shopify_id: variantData.id,
                inventory_item_shopify_id: variantData.inventory_item_id,
                sku: variantData.sku,
                option_1: variantData.option1,
                option_2: variantData.option2,
                option_3: variantData.option3,
                variant_1: optionNamesByPosition.variant_1 || null,
                variant_2: optionNamesByPosition.variant_2 || null,
                variant_3: optionNamesByPosition.variant_3 || null,
                barcode: variantData.barcode,
                requires_shipping: requiresShipping,
                inventory_policy: variantData.inventory_policy,
                inventory_quantity: variantData.inventory_quantity,
                inventory_management: inventoryManagement,
                fulfillment_service: variantData.fulfillment_service,
                taxable: variantData.taxable,
                weight: variantData.weight,
                weight_unit: variantData.weight_unit,
                image_url: variantData.image_id,
                createdAt: new Date(variantData.created_at),
                updatedAt: new Date(variantData.updated_at),
            };

            let variant;
            if (existingVariant) {
                await existingVariant.update(variantFields);
                variant = existingVariant;
            } else {
                variant = await db.variant.create(variantFields);
            }
            // Crear o actualizar precios
            for (const priceList of priceLists) {
                const price = parseFloat(variantData.price || 0);
                const compareAtPrice = parseFloat(variantData.compare_at_price || 0);
                const discount = compareAtPrice > 0 ? Math.ceil(((compareAtPrice - price) / compareAtPrice) * 100) : 0;

                const [priceRecord, created] = await db.price.findOrCreate({
                    where: {
                        variant_id: variant.id,
                        price_list_id: priceList.id
                    },
                    defaults: {
                        price,
                        compare_at_price: compareAtPrice,
                        discount,
                        currency: 'COP',
                        createdAt: new Date(),
                        updatedAt: new Date()
                    }
                });

                if (!created) {
                    await priceRecord.update({
                        price,
                        compare_at_price: compareAtPrice,
                        discount,
                        updatedAt: new Date()
                    });
                }
            }
        }

        return { id: newProduct.id, platform: 'Shopify', shopName };

    } catch (error) {
        console.error('Error al crear o actualizar el producto:', error.message);
        throw new Error('Hubo un error al procesar el producto.');
    }
};



exports.createMercadoLibreProduct = async (product) => {
    // Lógica para crear producto de MercadoLibre
    console.log('Creando producto en MercadoLibre:', product);
    // Simula la creación de un producto
    return { id: 2, platform: 'MercadoLibre', ...product };
};

exports.updateShopifyProduct = async (productData, header) => {
    let channel;

    try {
        channel = await db.channel.findOne({
            where: { name: 'shopify' }
        });

        if (!channel) {
            throw new Error('Canal "shopify" no encontrado.');
        }
    } catch (error) {
        console.error('Error al obtener el canal:', error.message);
        throw new Error('Hubo un error al obtener el canal.');
    }

    if (!header || !header.includes('.')) {
        throw new Error('Nombre de la tienda no válido. El encabezado debe contener un punto.');
    }

    const shopName = header.split('.')[0];
    console.log('Nombre de la tienda:', shopName);

    try {
        const credential = await db.credential.findOne({
            where: {
                [Op.or]: [
                    { shopify_domain: shopName },
                    { store_domain: shopName }
                ]
            }
        });

        if (!credential) {
            console.log('No se encontró el dominio en la tabla credential.');
            throw new Error('Dominio no encontrado en las credenciales.');
        }

        const userId = credential.user_id;
        console.log('CANAL', channel.id);

        let channelProduct = await db.channel_product.findOne({
            where: { ecommerce_id: productData.id }
        });

        if (!channelProduct) {
            throw new Error(`Producto con ecommerce_id ${productData.id} no encontrado.`);
        }

        const product = await db.product.findOne({
            where: { id: channelProduct.product_id }
        });

        if (!product) {
            throw new Error(`Producto con ID ${channelProduct.product_id} no encontrado en la tabla product.`);
        }

        const productFieldsToUpdate = {};
        const productChanges = [];

        if (product.title !== productData.title) {
            productChanges.push({
                field: 'title',
                oldValue: product.title,
                newValue: productData.title,
            });
            productFieldsToUpdate.title = productData.title;
        }

        if (product.product_type !== productData.product_type) {
            productChanges.push({
                field: 'product_type',
                oldValue: product.product_type,
                newValue: productData.product_type,
            });
            productFieldsToUpdate.product_type = productData.product_type;
        }

        if (product.tags !== productData.tags) {
            productChanges.push({
                field: 'tags',
                oldValue: product.tags,
                newValue: productData.tags,
            });
            productFieldsToUpdate.tags = productData.tags;
        }

        if (product.vendor !== productData.vendor) {
            productChanges.push({
                field: 'vendor',
                oldValue: product.vendor,
                newValue: productData.vendor,
            });
            productFieldsToUpdate.vendor = productData.vendor;
        }

        // Actualiza si hay cambios
        if (Object.keys(productFieldsToUpdate).length > 0) {
            await product.update(productFieldsToUpdate);

            await Promise.all(productChanges.map(change =>
                db.change_log.create({
                    user_id: userId,
                    product_id: product.id,
                    variant_id: null,
                    field: change.field,
                    oldValue: change.oldValue,
                    newValue: change.newValue,
                    state: 'update',
                })
            ));
        }


        const existingVariants = await db.variant.findAll({
            where: { product_id: product.id }
        });

        if (Array.isArray(productData.variants)) {
            const defaultPriceList = await db.price_list.findOne({
                where: { user_id: userId, default: true },
            });

            if (!defaultPriceList) {
                throw new Error('Lista de precios por defecto no encontrada.');
            }

            for (const variant of productData.variants) {
                console.log('Entra en el bucle de variantes');

                const existingVariant = await db.variant.findOne({
                    where: {
                        product_id: product.id,
                        sku: variant.sku,
                        variant_shopify_id: variant.id
                    }
                });

                const price = parseFloat(variant.price);
                const compareAtPrice = parseFloat(variant.compare_at_price || 0);
                const discount = compareAtPrice > 0 ? Math.ceil(((compareAtPrice - price) / compareAtPrice) * 100) : 0;

                const optionNamesByPosition = {};
                if (Array.isArray(productData.options)) {
                    productData.options.forEach(option => {
                        optionNamesByPosition[`variant_${option.position}`] = option.name;
                    });
                }

                if (!existingVariant) {
                    console.log('No existe la variante');

                    const newVariant = await db.variant.create({
                        user_id: userId,
                        variant_shopify_id: variant.id,
                        product_id: product.id,
                        barcode: variant.barcode,
                        sku: variant.sku,
                        inventory_item_shopify_id: variant.inventory_item_id,
                        inventory_quantity: variant.inventory_quantity,
                        inventory_policy: variant.inventory_policy,
                        inventory_management: variant.inventory_management,
                        fulfillment_service: variant.fulfillment_service,
                        requires_shipping: variant.requires_shipping,
                        taxable: variant.taxable,
                        weight: variant.weight,
                        weight_unit: variant.weight_unit,
                        title: variant.title,
                        option_1: variant.option1,
                        option_2: variant.option2,
                        option_3: variant.option3,
                        variant_1: optionNamesByPosition.variant_1 || null,
                        variant_2: optionNamesByPosition.variant_2 || null,
                        variant_3: optionNamesByPosition.variant_3 || null,
                    });

                    await db.price.create({
                        variant_id: newVariant.id,
                        price_list_id: defaultPriceList.id,
                        price,
                        compare_at_price: compareAtPrice,
                        currency: 'COP',
                        discount,
                    });

                    await db.change_log.create({
                        user_id: userId,
                        product_id: product.id,
                        variant_id: newVariant.id,
                        field: null,
                        oldValue: null,
                        newValue: JSON.stringify({
                            product: {
                                title: product.title,
                                product_type: product.product_type,
                            },
                            variant: {
                                sku: newVariant.sku,
                            },
                        }),
                        state: 'create',
                    });

                } else {
                    console.log('Si existe la varinate');

                    const variantChanges = [];

                    if (existingVariant.barcode !== variant.barcode) {
                        variantChanges.push({
                            field: 'barcode',
                            oldValue: existingVariant.barcode,
                            newValue: variant.barcode,
                        });
                    }

                    if (existingVariant.sku !== variant.sku) {
                        variantChanges.push({
                            field: 'sku',
                            oldValue: existingVariant.sku,
                            newValue: variant.sku,
                        });
                    }

                    if (variantChanges.length > 0) {
                        await Promise.all(variantChanges.map(change =>
                            db.change_log.create({
                                user_id: userId,
                                product_id: product.id,
                                variant_id: existingVariant.id,
                                field: change.field,
                                oldValue: change.oldValue,
                                newValue: change.newValue,
                                state: 'update',
                            })
                        ));
                    }

                    await existingVariant.update({
                        barcode: variant.barcode,
                        sku: variant.sku,
                        inventory_item_shopify_id: variant.inventory_item_id,
                        //inventory_quantity: variant.inventory_quantity,
                        inventory_policy: variant.inventory_policy,
                        inventory_management: variant.inventory_management,
                        fulfillment_service: variant.fulfillment_service,
                        requires_shipping: variant.requires_shipping,
                        taxable: variant.taxable,
                        weight: variant.weight,
                        weight_unit: variant.weight_unit,
                        title: variant.title,
                        discount: compareAtPrice > 0 ? Math.ceil(((compareAtPrice - price) / compareAtPrice) * 100) : 0,
                    });


                    const existingPrice = await db.price.findOne({
                        where: {
                            variant_id: existingVariant.id,
                            price_list_id: defaultPriceList.id,
                        }
                    });

                    if (existingPrice) {
                        const priceChanges = [];

                        if (parseFloat(existingPrice.price).toFixed(2) !== price.toFixed(2)) {
                            priceChanges.push({
                                field: 'price',
                                oldValue: existingPrice.price,
                                newValue: price,
                            });
                            existingPrice.price = price;
                        }

                        if (
                            compareAtPrice &&
                            parseFloat(existingPrice.compare_at_price || 0).toFixed(2) !== compareAtPrice.toFixed(2)
                        ) {
                            priceChanges.push({
                                field: 'compare_at_price',
                                oldValue: existingPrice.compare_at_price,
                                newValue: compareAtPrice,
                            });
                            existingPrice.compare_at_price = compareAtPrice;
                        }

                        existingPrice.discount = discount;

                        const cost = parseFloat(existingPrice.cost || 0);
                        const tier = calcularTier(cost, compareAtPrice);
                        existingPrice.tier = tier;

                        if (priceChanges.length > 0) {
                            await Promise.all(priceChanges.map(change =>
                                db.change_log.create({
                                    user_id: userId,
                                    product_id: product.id,
                                    variant_id: existingVariant.id,
                                    price_list_id: defaultPriceList.id,
                                    field: change.field,
                                    oldValue: change.oldValue,
                                    newValue: change.newValue,
                                    state: 'update',
                                })
                            ));

                            await existingPrice.save();
                        }

                    } else {
                        await db.price.create({
                            variant_id: existingVariant.id,
                            price_list_id: defaultPriceList.id,
                            price,
                            compare_at_price: compareAtPrice,
                            currency: 'COP',
                            discount,
                        });

                        await db.change_log.create({
                            user_id: userId,
                            product_id: product.id,
                            variant_id: existingVariant.id,
                            price_list_id: defaultPriceList.id,
                            field: 'price',
                            oldValue: null,
                            newValue: price,
                            state: 'create',
                        });
                    }
                }
            }
        }

        return {
            message: 'Producto y variantes actualizados o creados con éxito.'
        };

    } catch (error) {
        console.error('Error al actualizar el producto:', error.message);
        throw new Error('Hubo un error al actualizar el producto.');
    }
};

function calcularTier(cost, compareAtPrice) {
    if (!compareAtPrice || compareAtPrice <= 0 || cost <= 0) return 'Sin-Tier';
    if (cost === 0) return 'Oro';

    const margenPorcentaje = (1 - (cost / compareAtPrice)) * 100;

    if (margenPorcentaje >= 55) return 'Oro';
    if (margenPorcentaje >= 45 && margenPorcentaje < 55) return 'Plata';
    if (margenPorcentaje >= 37.5 && margenPorcentaje < 45) return 'Bronce';
    if (margenPorcentaje < 37.5) return 'Basic';

    return 'Sin-Tier';
}


exports.tierCalculate = async (cost, compareAtPrice) => {
    if (!compareAtPrice || compareAtPrice <= 0 || cost <= 0) return 'Sin-Tier';
    if (cost === 0) return 'Oro';

    const margenPorcentaje = (1 - (cost / compareAtPrice)) * 100;

    if (margenPorcentaje >= 55) return 'Oro';
    if (margenPorcentaje >= 45 && margenPorcentaje < 55) return 'Plata';
    if (margenPorcentaje >= 37.5 && margenPorcentaje < 45) return 'Bronce';
    if (margenPorcentaje < 37.5) return 'Basic';

    return 'Sin-Tier';
}


exports.deleteShopifyProduct = async (productPayload, header) => {
    const ecommerceId = productPayload.id;

    if (!ecommerceId) {
        throw new Error('ID del producto (ecommerce_id) no proporcionado.');
    }

    try {
        const channel = await db.channel.findOne({ where: { id: 1 } });

        if (!channel) {
            throw new Error('Canal "shopify" no encontrado.');
        }

        if (!header || !header.includes('.')) {
            throw new Error('Nombre de la tienda no válido. El encabezado debe contener un punto.');
        }

        const shopName = header.split('.')[0];

        const credential = await db.credential.findOne({
            where: {
                [Op.or]: [
                    { shopify_domain: shopName },
                    { store_domain: shopName }
                ]
            }
        });

        if (!credential) {
            throw new Error('Dominio no encontrado en las credenciales.');
        }

        const userId = credential.user_id;

        const channelProduct = await db.channel_product.findOne({
            where: {
                ecommerce_id: ecommerceId,
                channel_id: channel.id
            }
        });

        if (!channelProduct) {
            throw new Error('Producto no encontrado para el ecommerce_id proporcionado.');
        }

        const productId = channelProduct.product_id;

        // Obtener el producto antes de eliminarlo
        const product = await db.product.findOne({
            where: { id: productId },
            include: [{ model: db.variant }]
        });

        const firstVariant = product?.variants?.[0];
        const sku = firstVariant?.sku || null;

        // Registrar en change_log si hay SKU
        if (sku) {
            await db.change_log.create({
                user_id: userId,
                product_id: productId,
                field: 'delete_product',
                oldValue: channelProduct.ecommerce_id_2 || null,
                newValue: sku,
                state: 'delete',
            });
        }

        // Eliminar producto (en cascada variantes, precios, etc.)
        await db.product.destroy({
            where: { id: productId }
        });

        return { success: true, id: productId, message: 'Producto eliminado correctamente.' };

    } catch (error) {
        console.error('Error al eliminar el producto:', error.message);
        throw new Error('Hubo un error al eliminar el producto.');
    }
};


exports.forceLogProductChanges = async (header) => {
    if (!header || !header.includes('.')) {
        throw new Error('Nombre de la tienda no válido. El encabezado debe contener un punto.');
    }

    const shopName = header.split('.')[0];
    console.log('Dominio recibido:', shopName);

    const credential = await db.credential.findOne({
        where: {
            [Op.or]: [
                { shopify_domain: shopName },
                { store_domain: shopName }
            ]
        }
    });

    if (!credential) {
        throw new Error(`No se encontró el dominio ${shopName} en la tabla credential.`);
    }

    const userId = credential.user_id;

    const defaultPriceList = await db.price_list.findOne({
        where: { user_id: userId, default: true }
    });

    if (!defaultPriceList) {
        throw new Error(`No se encontró lista de precios por defecto para el usuario ${userId}.`);
    }

    const products = await db.product.findAll({
        where: { user_id: userId }
    });

    for (const product of products) {
        const variants = await db.variant.findAll({
            where: { product_id: product.id }
        });

        for (const variant of variants) {
            const price = await db.price.findOne({
                where: {
                    variant_id: variant.id,
                    price_list_id: defaultPriceList.id
                }
            });

            if (price) {
                await db.change_log.create({
                    user_id: userId,
                    product_id: product.id,
                    variant_id: variant.id,
                    price_list_id: defaultPriceList.id,
                    field: 'price',
                    oldValue: price.price,
                    newValue: price.price,
                    state: 'update',
                });
            }
        }
    }

    return { message: `Se registraron cambios forzados para los productos del usuario ${userId}.` };
};
