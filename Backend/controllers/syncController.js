const db = require('../models');
const axios = require('axios');
const syncFunctions = require('../functions/sync');
const { recursiveEnqueue, recursiveEnqueueUpdate, recursiveEnqueueInventory } = require('../functions/aws')
const { Op } = require("sequelize");

exports.send = async (req, res, next) => {
    const user_id = req?.params?.user_id || req.body.user_id;
    const { create, update, updateInventory, fromCron = false } = req.body;

    console.log('--- INICIO DEL PROCESO ---');
    console.log('ID de usuario:', user_id);

    const userCredentials = await db.credential.findOne({ where: { user_id: user_id } });

    if (!userCredentials) {
        console.log('No se encontraron credenciales para el usuario:', user_id);
        if (!fromCron) {
            return res.status(404).json({ message: 'No se encontraron credenciales para este usuario.' });
        }
        console.log('No se encontraron credenciales para el usuario en cron');
        return;
    }

    const { shopify_domain, token_shopify, shopify_domain_2, token_shopify_2 } = userCredentials.dataValues;

    try {
        const userParameters = await db.sync_parameter.findOne({ where: { user_id } });

        if (!userParameters) {
            console.log('No se encontraron parámetros para el usuario:', user_id);
            if (!fromCron) {
                return res.status(404).json({ message: 'No se encontraron parámetros para este usuario.' });
            }
            console.log('No se encontraron parámetros para el usuario en cron');
            return;
        }

        const {
            title, product_type, price, compare_at_price,
            price_2, compare_at_price_2,
            tags, vendor, description, status, inventory_quantity, weight, weight_unit,
            check_primary, check_secondary, channels, check_create,
            check_price_full, check_inventory_primary, check_inventory_secondary,
            restriction, field_restriction, field_restriction_2,
        } = userParameters.dataValues;

        const cleanVariantsForPrimary = (variants) => {
            return variants.map(variant => {
                if (!variant) return {};
                variant.price = String(variant.price);
                variant.compare_at_price = variant.compare_at_price === null || variant.compare_at_price === 0 ? null : String(variant.compare_at_price);
                const fieldsToDelete = [
                    'images',
                    'option_1', 'option_2', 'option_3',
                    'variant_1', 'variant_2', 'variant_3',
                    'images', 'discount', 'cost', 'currency',
                    'taxable', ,
                    'tax_percentage',
                    ...(!price ? ['price'] : []),
                    ...(!compare_at_price ? ['compare_at_price'] : []),
                    ...(!inventory_quantity ? ['inventory_quantity'] : []),
                    ...(!weight ? ['weight'] : []),
                    ...(!weight_unit ? ['weight_unit'] : []),
                ];
                fieldsToDelete.forEach(field => delete variant[field]);
                return variant;
            });
        };

        const cleanVariantsForSecondary = (variants) => {
            return variants.map(variant => {
                if (!variant) return {};
                variant.price = String(variant.price);
                variant.compare_at_price = variant.compare_at_price === null || variant.compare_at_price === 0 ? null : String(variant.compare_at_price);
                const fieldsToDelete = [
                    ...(!price_2 ? ['price'] : []),
                    ...(!compare_at_price_2 ? ['compare_at_price_2', 'compare_at_price'] : []),
                    ...(!inventory_quantity ? ['inventory_quantity'] : []),
                    ...(!weight ? ['weight'] : []),
                    ...(!weight_unit ? ['weight_unit'] : []),
                ];
                fieldsToDelete.forEach(field => delete variant[field]);
                return variant;
            });
        };

        const processProducts = (products, isUpdate = false) => {
            if (!products || !Array.isArray(products)) return [];
            return products.map((product) => {
                if (!product) return {};

                if (channels === true) {
                    product.variants.forEach(v => {
                        if (!v.option1 && v.option_1) v.option1 = v.option_1;
                        if (!v.option2 && v.option_2) v.option2 = v.option_2;
                        if (!v.option3 && v.option_3) v.option3 = v.option_3;
                    });
                    buildOptionsIfNeeded(product);
                }

                if (product.variants && Array.isArray(product.variants)) {
                    const isSecondary = !!product.ecommerce_id_2;
                    product.variants = isSecondary ? cleanVariantsForSecondary(product.variants) : cleanVariantsForPrimary(product.variants);
                    if (channels === true) buildOptionsIfNeeded(product);
                }

                const fieldsToDelete = [
                    'user_id',
                    'currency',
                    'cost',
                    'discount',
                    ...(!vendor ? ['vendor'] : []),
                    ...(!description ? ['description'] : []),
                    'template',
                    ...(isUpdate && tags === false ? ['tags'] : []),
                    ...(isUpdate && status === false ? ['status'] : []),
                    ...(isUpdate && title === false ? ['title'] : []),
                    ...(!product_type ? ['product_type'] : []),
                    'state', 'createdAt', 'updatedAt',
                ];
                fieldsToDelete.forEach(field => delete product[field]);

                return product;
            });
        };

        const applyFieldRestriction = (products) => {
            return products.map(product => {
                if (typeof product.tags === 'string') {
                    const tagList = product.tags.split(',').map(t => t.trim().toLowerCase());

                    let shouldArchive = false;

                    // Caso 1: field_restriction (permitidos)
                    if (restriction === true && field_restriction) {
                        const allowedValues = field_restriction.split(',').map(v => v.trim().toLowerCase());
                        const matchesAllowed = allowedValues.some(val => tagList.includes(val));
                        if (!matchesAllowed) {
                            shouldArchive = true; // No está permitido → archivar
                        }
                    }

                    // Caso 2: field_restriction_2 (prohibidos)
                    if (field_restriction_2) {
                        const blockedValues = field_restriction_2.split(',').map(v => v.trim().toLowerCase());
                        const matchesBlocked = blockedValues.some(val => tagList.includes(val));
                        if (matchesBlocked) {
                            shouldArchive = true; // Está prohibido → archivar
                        }
                    }

                    // Aplicar estado según resultado combinado
                    if (shouldArchive) {
                        product.status = 'archived';
                    } else if (product.status === 'archived') {
                        product.status = 'active';
                    }
                }

                return product;
            });
        };



        const processedCreate = Array.isArray(create) ? processProducts(create) : [];
        const processedUpdate = Array.isArray(update) ? processProducts(update, true) : [];

        const createForPrimary = processedCreate;
        const createForSecondary = processedCreate.filter(p => !p.ecommerce_id_2);
        const updateForPrimary = processedUpdate;
        const updateForSecondary = processedUpdate.filter(p => p.ecommerce_id_2);

        const cleanCreateForPrimary = createForPrimary.map(({ ecommerce_id, ecommerce_id_2, ...rest }) => rest);
        const cleanUpdateForPrimary = updateForPrimary.map(({ ecommerce_id_2, ...rest }) => rest);
        const cleanCreateForSecondary = createForSecondary.map(({ ecommerce_id, ...rest }) => rest);
        const cleanUpdateForSecondary = updateForSecondary.map(({ ecommerce_id, ...rest }) => rest);

        const cleanCreateForSecondaryWithRestriction = applyFieldRestriction(cleanCreateForSecondary);
        const cleanUpdateForSecondaryWithRestriction = applyFieldRestriction(cleanUpdateForSecondary);

        const applyCheckPriceFullOnlySecondary = (products) => {
            return products.map(product => {
                if (product.variants && Array.isArray(product.variants)) {
                    product.variants = product.variants.map(variant => {
                        if (
                            check_price_full &&
                            variant.compare_at_price !== null &&
                            variant.compare_at_price !== 0 &&
                            variant.compare_at_price !== '0'
                        ) {
                            //console.log(`✅ Aplicando check_price_full para SKU ${variant.sku}`);
                            variant.price = String(variant.compare_at_price);
                            variant.compare_at_price = null;
                        } else {
                            variant.price = String(variant.price);
                            variant.compare_at_price = variant.compare_at_price === null ? null : String(variant.compare_at_price);
                        }
                        return variant;
                    });
                }
                return product;
            });
        };

        const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

        const cleanCreateForSecondaryAdjusted = applyCheckPriceFullOnlySecondary(deepClone(cleanCreateForSecondaryWithRestriction));
        const cleanUpdateForSecondaryAdjusted = applyCheckPriceFullOnlySecondary(deepClone(cleanUpdateForSecondaryWithRestriction));

        // Indicadores para controlar si se encoló algo
        let encoladoPrincipal = false;
        let encoladoSecundario = false;

        console.log("check_primary:", check_primary);
        console.log("check_create:", check_create);
        console.log("channels:", userParameters.channels);

        if (check_primary) {
            if (cleanCreateForPrimary.length > 0) {
                console.log('📦 JSON que se va a encolar para dominio PRINCIPAL:', JSON.stringify(cleanCreateForPrimary, null, 2));
                console.log('Encolando productos para crear en dominio PRINCIPAL...');
                await recursiveEnqueue(cleanCreateForPrimary, shopify_domain, token_shopify, 0);
                encoladoPrincipal = true;
            }
        } else if (check_primary && userParameters.channels === true) {
            console.log('🛑 El campo "channels" o "check_primary" está en true. No se encolarán productos para creación en el dominio PRINCIPAL.');
        }

        if (check_primary && cleanUpdateForPrimary.length > 0) {
            console.log('Encolando productos para actualizar en dominio PRINCIPAL...');
            console.log('📦 JSON que se va a encolar para dominio PRINCIPAL:', JSON.stringify(cleanUpdateForPrimary, null, 2));
            await recursiveEnqueueUpdate(cleanUpdateForPrimary, shopify_domain, token_shopify, 0);
            encoladoPrincipal = true;
        } else {
            console.log('🛑 No se encolarán productos para actualización en el dominio PRINCIPAL.');
        }

        if (check_secondary && shopify_domain_2 && token_shopify_2) {
            if (cleanCreateForSecondaryAdjusted.length > 0) {
                console.log('Encolando productos para crear en dominio SECUNDARIO...');
                await recursiveEnqueue(cleanCreateForSecondaryAdjusted, shopify_domain_2, token_shopify_2, 0);
                encoladoSecundario = true;
            }
            if (cleanUpdateForSecondaryAdjusted.length > 0) {
                console.log('Encolando productos para actualizar en dominio SECUNDARIO...');
                await recursiveEnqueueUpdate(cleanUpdateForSecondaryAdjusted, shopify_domain_2, token_shopify_2, 0);
                encoladoSecundario = true;
            }
        } else if (check_secondary) {
            console.log('⚠️ No hay credenciales secundarias para enviar productos con ecommerce_id_2');
        } else {
            console.log('🛑 check_secondary está en false. No se encolarán productos al dominio SECUNDARIO.');
        }

        // --- Procesar inventario, respetando check_inventory_primary y check_inventory_secondary ---
        if (Array.isArray(updateInventory) && updateInventory.length > 0) {
            //console.log('📥 Inventario recibido en send:', JSON.stringify(updateInventory, null, 2));

            try {
                // Enviar al dominio principal solo si está activado en parámetros
                if (check_inventory_primary === true) {
                    await recursiveEnqueueInventory([...updateInventory], shopify_domain, token_shopify, 0);
                    console.log('✅ Inventario enviado al dominio principal');
                } else {
                    console.log('🛑 check_inventory_primary está en false. No se enviará inventario al dominio principal.');
                }

                // Enviar al dominio secundario solo si está activado y hay credenciales
                if (check_inventory_secondary === true) {
                    if (shopify_domain_2 && token_shopify_2) {
                        console.log('🔎 Dominio secundario encontrado. Procesando inventario...');

                        const updateInventorySecondary = updateInventory.map(item => ({
                            inventory_item_id: item.inventory_item_id_2,
                            location_id: item.location_id_2,
                            available: item.available
                        }));

                        //console.log('📥 Inventario preparado para dominio secundario:', JSON.stringify(updateInventorySecondary, null, 2));

                        await recursiveEnqueueInventory(updateInventorySecondary, shopify_domain_2, token_shopify_2, 0);
                        console.log('✅ Inventario enviado al dominio secundario');
                    } else {
                        console.log('⚠️ No hay credenciales secundarias para enviar inventario con ecommerce_id_2');
                    }
                } else {
                    console.log('🛑 check_inventory_secondary está en false. No se enviará inventario al dominio secundario.');
                }

                await syncFunctions.logSync(user_id, fromCron ? 'Automatic-Inventario' : 'Manual-Inventario');
            } catch (err) {
                console.error('❌ Error al encolar cambios de inventario:', err);
                if (!fromCron) {
                    return res.status(500).json({
                        message: 'Error al actualizar inventario.',
                        error: err?.message || String(err)
                    });
                }
            }
        }
        // Solo retornar al final
        if (!fromCron) {
            if (encoladoPrincipal || encoladoSecundario) {
                await syncFunctions.logSync(user_id, 'Manual');
                return res.status(200).json({ message: 'Productos e inventario encolados exitosamente.' });
            } else {
                return res.status(200).json({ message: 'No hubo productos ni inventario que encolar.' });
            }
        }

    } catch (error) {
        console.error('--- ERROR DETECTADO ---');
        console.error('Detalles del error:', error);
        if (!fromCron) {
            return res.status(500).json({
                message: 'Error al ejecutar el proceso.',
                error: error?.message || String(error)
            });
        }
        console.log('Error durante la ejecución desde cron:', error.message || error);
    }
};


function buildOptionsIfNeeded(product) {
    if (!product || !Array.isArray(product.variants)) return;

    const optionNames = { option1: null, option2: null, option3: null };
    const option1Values = new Set();
    const option2Values = new Set();
    const option3Values = new Set();

    const seenCombinations = new Set();
    const uniqueVariants = [];

    for (const v of product.variants) {
        // Preparar para opciones
        if (v.option1) {
            option1Values.add(v.option1);
            optionNames.option1 = optionNames.option1 || v.variant_1;
        }
        if (v.option2) {
            option2Values.add(v.option2);
            optionNames.option2 = optionNames.option2 || v.variant_2;
        }
        if (v.option3) {
            option3Values.add(v.option3);
            optionNames.option3 = optionNames.option3 || v.variant_3;
        }

        // Verificar duplicados
        const comboKey = [v.option1, v.option2, v.option3].join('|').toLowerCase().trim();
        if (!seenCombinations.has(comboKey)) {
            seenCombinations.add(comboKey);
            uniqueVariants.push(v);
        } else {
            console.warn(`⚠️ Variante duplicada eliminada: ${comboKey}`);
        }
    }

    // Reemplazar variantes por las únicas
    product.variants = uniqueVariants;

    // Construir el bloque product.options
    const options = [];
    if (optionNames.option1 && option1Values.size > 0) {
        options.push({ name: optionNames.option1, values: Array.from(option1Values) });
    }
    if (optionNames.option2 && option2Values.size > 0) {
        options.push({ name: optionNames.option2, values: Array.from(option2Values) });
    }
    if (optionNames.option3 && option3Values.size > 0) {
        options.push({ name: optionNames.option3, values: Array.from(option3Values) });
    }

    if (options.length > 0) {
        product.options = options;
    }
}



exports.changeRecords = async (req, res) => {
    const { user_id } = req.params; // user_id obtenido de los parámetros de la solicitud
    const { state, field, fromDate, toDate } = req.query;

    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 100;
        const offset = (page - 1) * limit;

        const whereCondition = {
            ...(state ? { state: state } : {}),
            ...(field ? { field: field } : {}),
            ...(fromDate ? { createdAt: { [Op.gte]: new Date(`${fromDate}T00:00:00.000Z`) } } : {}),
            ...(toDate ? { createdAt: { [Op.lte]: new Date(`${toDate}T23:59:59.999Z`) } } : {}),
            [Op.and]: [
                { oldValue: { [Op.ne]: null } },
                { oldValue: { [Op.ne]: '' } },
                { newValue: { [Op.ne]: null } },
                { newValue: { [Op.ne]: '' } },
            ],
        };

        // Consultar los registros de change_log asociados al user_id
        const changeLogs = await db.change_log.findAll({
            limit: limit,
            offset: offset,
            where: whereCondition,
            order: [['createdAt', 'DESC']], // Ordenar por fecha de creación descendente
            include: [
                {
                    model: db.product,
                    required: true, // Asegura que solo se incluyan registros con coincidencia en product
                    where: { user_id },
                    include: [
                        {
                            model: db.variant, // Incluye las variantes asociadas al producto
                            required: true,
                            where: { user_id },
                        },
                    ],
                },
                {
                    model: db.price_list, // Información adicional de price_list
                    required: false,
                },
                {
                    model: db.channel, // Información adicional de channel
                    required: false,
                },
            ],
        });

        const totalRecords = await db.change_log.count({
            where: whereCondition,
        });

        // Verifica si hay resultados
        if (changeLogs.length > 0) {
            return res.status(200).json({
                rows: changeLogs,
                total: totalRecords,
            });
        } else {
            return res.status(200).json({
                rows: [],
                total: 0,
                message: 'No se encontraron registros de cambios asociados al usuario.',
            });
        }
    } catch (error) {
        console.error('Error en la consulta de registros:', error);
        return res.status(500).json({
            error: 'Error en el servidor',
            message: error.message,
        });
    }
};


exports.syncRecords = async (req, res) => {
    const { user_id } = req.params; // user_id obtenido de los parámetros de la solicitud
    const { sync_form, fromDate, toDate } = req.query;

    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 100;
        const offset = (page - 1) * limit;

        const whereCondition = {
            user_id,
            ...(sync_form ? { sync_form: sync_form } : {}),
            ...(fromDate
                ? { createdAt: { [Op.gte]: new Date(`${fromDate}T00:00:00.000Z`) } } // Desde la fecha dada en adelante
                : {}),
            ...(toDate
                ? { createdAt: { [Op.lte]: new Date(`${toDate}T23:59:59.999Z`) } } // Hasta la fecha dada
                : {}),
        };

        // Consultar los registros de change_log asociados al user_id
        const syncLogs = await db.sync_log.findAll({
            limit: limit,
            offset: offset,
            where: whereCondition,
            order: [['createdAt', 'DESC']],
        });

        const totalRecords = await db.sync_log.count({
            where: whereCondition,
        });

        // Verifica si hay resultados
        if (syncLogs.length > 0) {
            return res.status(200).json({
                rows: syncLogs,
                total: totalRecords,
            });
        } else {
            return res.status(200).json({
                rows: [],
                total: 0,
                message: 'No se encontraron registros de sincronización asociados al usuario.',
            });
        }
    } catch (error) {
        console.error('Error en la consulta de registros:', error);
        return res.status(500).json({
            error: 'Error en el servidor',
            message: error.message,
        });
    }
};