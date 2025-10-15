const db = require('../models');
const axios = require('axios');
const { Op } = require('sequelize');
const getEncryptedText = require('../utils/encrypt');
const auxiliaryFunctions = require('../functions/auxiliary')
const productsFunctions = require('../functions/product');

exports.importHistoweb = async (req, res, next) => {
    console.log('Llama a la funcion de importar histoweb');

    console.log(req);

    const { user_id } = req.params || req.body;

    console.log('ID del usuario:', user_id);


    try {
        // Buscar en la tabla credentials los datos del usuario
        const credentials = await db.credential.findOne({ where: { user_id } });

        const priceLists = await db.price_list.findAll({
            where: { user_id },
        });

        // Actualizar precios en la lista de precios predeterminada
        const defaultPriceList = await db.price_list.findOne({
            where: { user_id, default: true },
        });

        if (!credentials) {
            return res.status(404).json({ error: 'No se encontraron credenciales para el usuario especificado.' });
        }

        const { token_histoweb, url_histoweb_products, url_histoweb_services } = credentials;

        if (!token_histoweb || (!url_histoweb_products && !url_histoweb_services)) {
            return res.status(400).json({ error: 'Las credenciales están incompletas.' });
        }

        // Validar si las URLs son válidas
        const urls = [url_histoweb_products, url_histoweb_services].filter(Boolean);
        for (const url of urls) {
            try {
                new URL(url);
            } catch (err) {
                return res.status(400).json({ error: `La URL proporcionada (${url}) no es válida.` });
            }
        }

        const encryptedText = getEncryptedText(token_histoweb);

        // Realizar solicitudes a las URLs
        const responses = await Promise.all(
            urls.map((url) =>
                axios.get(url, { headers: { 'ApiSignature': encryptedText } }).then((response) => ({
                    data: response.data.response_body,
                    type: url === url_histoweb_products ? 'product' : 'service',
                }))
            )
        );

        // Fusionar datos y agregar el tipo
        const allData = responses.flatMap(({ data, type }) =>
            data.map((item) => ({
                ...item,
                type, // Agregar el tipo al ítem
            }))
        );

        // Seleccionar dos productos y dos servicios
        const products = allData.filter(item => item.type === 'product').slice(0, 1000000);
        const services = allData.filter(item => item.type === 'service').slice(0, 1000000);
        const selectedData = [...products, ...services];

        const incomingSkus = selectedData.map(item => item.sku);

        console.log('SKUS que vienen', incomingSkus);


        const outdatedProducts = await db.product.findAll({
            where: {
                user_id,
                status: { [Op.not]: 'archived' },
                '$variants.sku$': { [Op.notIn]: incomingSkus },
            },
            include: [{ model: db.variant }],
        });

        for (const product of outdatedProducts) {
            for (const variant of product.variants) {
                // Crea un registro en el log para cada variante
                await db.change_log.create({
                    product_id: product.id,
                    variant_id: variant.id, // Guarda el ID de la variante
                    price_list_id: defaultPriceList.id,
                    field: 'status',
                    oldValue: product.status,
                    newValue: 'archived',
                    state: 'update',
                });
            }
            // Actualiza el estado del producto
            product.status = 'archived';
            await product.save();
        }

        // Configuración para productos y servicios
        const typeConfig = {
            product: {
                product_type: 'PRODUCTO',
                template: 'product',
                requires_shipping: true,
                inventory_management: 'shopify',
                additionalFields: (item) => ({
                    tags: auxiliaryFunctions.formatTags([item.product_laboratory, item.product_type, item.product_use]),
                }),
            },
            service: {
                product_type: 'SERVICIO',
                template: 'service',
                requires_shipping: false,
                inventory_management: null,
                additionalFields: (item) => ({
                    tags: auxiliaryFunctions.formatTags([item.product_laboratory, item.product_type, item.product_use]),
                }),
            },
        };

        const allProcessedItems = [];

        for (const item of selectedData) {
            const typeKey = item.type; // 'product' o 'service'
            const typeSettings = typeConfig[typeKey];

            const taxable = item.tax_percentage !== 0;
            const price = parseFloat(item.discount_price).toFixed(2);
            const compareAtPrice = item.regular_price > item.discount_price
                ? parseFloat(item.regular_price).toFixed(2)
                : null;

            const variant = await db.variant.findOne({
                where: { sku: item.sku },
                include: [{ model: db.product, where: { user_id } }],
            });

            if (!variant) {
                console.log('Entra en no hay variante');

                // Crear producto y variante
                const newProduct = await db.product.create({
                    title: item.name,
                    user_id,
                    status: 'draft',
                    description: item.product_laboratory || '',
                    product_type: typeSettings.product_type,
                    vendor: item.product_laboratory || '',
                    template: typeSettings.template,
                    ...typeSettings.additionalFields(item),
                });
                const newVariant = await db.variant.create({
                    product_id: newProduct.id,
                    user_id: newProduct.user_id,
                    title: 'Default Title',
                    option_1: 'Default Title',
                    sku: item.sku,
                    barcode: item.barcode,
                    inventory_policy: 'deny',
                    taxable: true,
                    tax_percentage: item.tax_percentage,
                    weight: null,
                    weight_unit: '',
                    inventory_management: typeSettings.inventory_management,
                    inventory_quantity: item.stock_quantity,
                    fulfillment_service: null,
                    price,
                    compare_at_price: compareAtPrice,
                    requires_shipping: typeSettings.requires_shipping,
                });

                await db.change_log.create({
                    product_id: newProduct.id,
                    variant_id: newVariant.id,
                    field: null,
                    oldValue: null,
                    newValue: JSON.stringify({
                        product: {
                            title: newProduct.title,
                            product_type: newProduct.product_type,
                        },
                        variant: {
                            sku: newVariant.sku,
                        },
                    }),
                    state: 'create', // Estado de creación
                });


                for (const priceList of priceLists) {
                    await db.price.create({
                        variant_id: newVariant.id,
                        price_list_id: priceList.id,
                        price,
                        compare_at_price: compareAtPrice,
                        currency: 'COP',
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    });
                }

                allProcessedItems.push(newProduct);
                continue;
            }

            console.log('Entra en si hay variante');
            const existingProduct = variant.product;

            if (existingProduct.status === 'archived') {
                await db.change_log.create({
                    product_id: existingProduct.id,
                    variant_id: variant.id,
                    field: 'status',
                    oldValue: 'archived',
                    newValue: 'draft',
                    state: 'update',
                });
                existingProduct.status = 'draft';
                await existingProduct.save();
            }

            if (variant.inventory_quantity !== item.stock_quantity) {
                await db.change_log.create({
                    product_id: existingProduct.id,
                    variant_id: variant.id,
                    field: 'inventory_quantity',
                    oldValue: variant.inventory_quantity,
                    newValue: item.stock_quantity,
                    state: 'update',
                });

                // Actualizar la cantidad en la base de datos
                variant.inventory_quantity = item.stock_quantity;
            }

            if (defaultPriceList) {
                console.log('entra en if');

                const existingPrice = await db.price.findOne({
                    where: { variant_id: variant.id, price_list_id: defaultPriceList.id },
                });

                if (existingPrice) {
                    console.log('entra en if');

                    const changes = [];

                    if (parseFloat(existingPrice.price).toFixed(2) !== price) {
                        changes.push({
                            field: 'price',
                            oldValue: existingPrice.price,
                            newValue: parseFloat(price),
                        });
                        existingPrice.price = price;
                    }

                    if (
                        compareAtPrice &&
                        parseFloat(existingPrice.compare_at_price || 0).toFixed(2) !== compareAtPrice
                    ) {
                        changes.push({
                            field: 'compare_at_price',
                            oldValue: existingPrice.compare_at_price,
                            newValue: compareAtPrice,
                        });
                        existingPrice.compare_at_price = compareAtPrice;
                    }

                    if (changes.length > 0) {
                        await Promise.all(
                            changes.map((change) =>
                                db.change_log.create({
                                    product_id: existingProduct.id,
                                    variant_id: variant.id,
                                    price_list_id: defaultPriceList.id,
                                    field: change.field,
                                    oldValue: change.oldValue,
                                    newValue: change.newValue,
                                    state: 'update',
                                })
                            )
                        );

                        existingPrice.updatedAt = new Date();
                        await existingPrice.save();
                        console.log(`Precio actualizado para el SKU ${item.sku}`);

                    }
                } else {
                    console.log('else');
                    await db.price.create({
                        variant_id: variant.id,
                        price_list_id: defaultPriceList.id,
                        price,
                        compare_at_price: compareAtPrice,
                        currency: 'COP',
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    });
                }
            }

            const changes = [];

            /* if (existingProduct.title !== item.name) {
                changes.push({
                    field: 'title',
                    oldValue: existingProduct.title,
                    newValue: item.name,
                });
                existingProduct.title = item.name;
            } */

            if (changes.length > 0) {
                await Promise.all(
                    changes.map((change) =>
                        db.change_log.create({
                            product_id: existingProduct.id,
                            variant_id: variant.id,
                            field: change.field,
                            oldValue: change.oldValue,
                            newValue: change.newValue,
                            state: 'update',
                        })
                    )
                );
            }

            await existingProduct.save();
            await variant.save();

            allProcessedItems.push(existingProduct);
        }

        res.status(200).json({
            message: 'Datos procesados correctamente',
            products: allProcessedItems
        });
    } catch (error) {
        console.error('Error al importar datos:', error);

        if (error.isAxiosError) {
            return res.status(500).json({ error: 'Error en la solicitud a la API de Histoweb.' });
        }

        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

exports.importSerpi = async function (req, res, next) {
    const { user_id } = req.params || req.body;

    console.log(user_id);


    try {
        // Obtener credenciales y parámetros
        const credentials = await db.credential.findOne({ where: { user_id } });
        const parameters = await db.sync_parameter.findOne({ where: { user_id } });

        if (!credentials) {
            return res.status(404).json({ error: 'No se encontraron credenciales para el usuario especificado.' });
        }

        if (!parameters) {
            return res.status(404).json({ error: 'No se encontraron parámetros para el usuario especificado.' });
        }

        const { token_serpi, secret_key_serpi } = credentials;
        const { price_list_serpi, branch_serpi, security_inventory, all_products } = parameters;

        console.log(branch_serpi);
        console.log(price_list_serpi);
        console.log(all_products);

        // Definir URLs de las APIs
        let API_article = 'https://apis.serpi.com.co/api/v1/Articulo';
        let API_price_list = 'https://apis.serpi.com.co/api/v1/ListaPrecioDetalle?idListaPrecio=';
        let API_brand = 'https://apis.serpi.com.co/api/v1/Marca';
        let API_article_category = 'https://apis.serpi.com.co/api/v1/CategoriaArticulo';
        let API_line = 'https://apis.serpi.com.co/api/v1/Linea';
        let API_inventory_balance = 'https://apis.serpi.com.co/api/v1/SaldoInventario?fechaCorte=2050-01-01&idBodega=';
        let API_fields_article = 'https://apis.serpi.com.co/api/v1/CamposArticulo';
        let API_type_article = 'https://apis.serpi.com.co/api/v1/TipoPresentacion'

        // Ajustar URL según las condiciones
        const checkBodegas = 0;
        const checkpricelist = 0;

        if (checkBodegas === 1) {
            API_inventory_balance = 'https://apis.serpi.com.co/api/v1/SaldoInventario?fechaCorte=2050-01-01';
        } else {
            API_inventory_balance += branch_serpi;
        }

        if (checkpricelist === 1) {
            API_price_list = 'https://apis.serpi.com.co/api/v1/ListaPrecioDetalle?idListaPrecio=2';
        } else {
            API_price_list += price_list_serpi;
        }

        const headers = {
            'secretkey': secret_key_serpi,
            'Authorization': `Bearer ${token_serpi}`
        };

        // Realizar las peticiones paralelas para obtener los datos de los productos
        const [
            response_article,
            response_price_list,
            response_brand,
            response_article_category,
            response_line,
            response_inventory_balance,
            response_fields_article,
            response_type_article
        ] = await Promise.all([
            axios.get(API_article, { headers }).catch(error => { throw new Error('Error al obtener datos de artículos: ' + error.message); }),
            axios.get(API_price_list, { headers }).catch(error => { throw new Error('Error al obtener datos de la lista de precios: ' + error.message); }),
            axios.get(API_brand, { headers }).catch(error => { throw new Error('Error al obtener datos de marcas: ' + error.message); }),
            axios.get(API_article_category, { headers }).catch(error => { throw new Error('Error al obtener datos de categorías de artículos: ' + error.message); }),
            axios.get(API_line, { headers }).catch(error => { throw new Error('Error al obtener datos de líneas: ' + error.message); }),
            axios.get(API_inventory_balance, { headers }).catch(error => { throw new Error('Error al obtener datos de saldo de inventario: ' + error.message); }),
            axios.get(API_fields_article, { headers }).catch(error => { throw new Error('Error al obtener datos de campos de artículos: ' + error.message); }),
            axios.get(API_type_article, { headers }).catch(error => { throw new Error('Error al obtener datos de tipo de presentación: ' + error.message); })
        ]);

        const data_article = response_article.data.result;
        const data_price_list = response_price_list.data.result;
        const data_brand = response_brand.data.result;
        const data_article_category = response_article_category.data.result;
        const data_line = response_line.data.result;
        const data_inventory_balance = response_inventory_balance.data.result;
        const data_fields_article = response_fields_article.data.result;
        const data_type_article = response_type_article.data.result;

        // Filtrar y transformar los productos
        if (Array.isArray(data_article) && data_article.length > 0) {
            const transformedProducts = data_article
                .filter(product => product.exportable)
                .map(product => {
                    const matchingData = data_price_list.find(data => data.id_articulo === product.id);
                    const matchingData2 = data_brand.find(data => data.id === product.idmarca);
                    const matchingData3 = data_article_category.find(data => data.id === product.idcategoria);
                    const matchingData4 = data_line.find(data => data.id === product.idlinea);
                    const matchingData5 = data_inventory_balance.find(data => data.idArticulo === product.id);
                    const matchingData6 = data_type_article.find(data => data.id === product.idpresentacion);

                    const isExportable = product.exportable;
                    let inventory = matchingData5 ? matchingData5.saldo : 0;
                    let variant_price = matchingData ? matchingData.precio.toFixed(2) : '0.00';
                    const discount = matchingData ? matchingData.descuento.toFixed(2) : '0.00';

                    // Aplicar seguridad de inventario si corresponde
                    if (security_inventory && inventory === 1) {
                        inventory = 0; // Si se activa la seguridad de inventario, no permitir inventario si es 1
                    }

                    let compare_price = null;
                    if (discount > 0) {
                        compare_price = parseFloat(variant_price);
                        variant_price = (compare_price - (compare_price * (discount / 100))).toFixed(2);

                        // Si el precio con descuento es igual al precio original, dejar compare_price en null
                        if (parseFloat(variant_price) === compare_price) {
                            compare_price = null;
                        }
                    }

                    console.log(compare_price);


                    const variant_sku = product.id.toString();
                    const variant_vendor = matchingData2 ? matchingData2.descripcion : "";
                    const variant_category = matchingData3 ? matchingData3.descripcion : "";
                    const linea = matchingData4 ? matchingData4.descripcion : "";
                    const type_article = matchingData6 ? matchingData6.descripcion : "";

                    // Obtener las descripciones de los campos personalizados
                    const customFieldDescriptions = Array.isArray(product.camposPersonalizados)
                        ? product.camposPersonalizados.flatMap(([field, values]) => {
                            const campoDetail = data_fields_article.find(data => data.campo.descripcion_campoarticulo === field);
                            if (campoDetail) {
                                return values.map(value => {
                                    const detail = campoDetail.detalle.find(d => Object.keys(d)[0] === value);
                                    return detail ? detail[value] : null;
                                }).filter(desc => desc !== null && desc.toLowerCase() !== 'no aplica');
                            }
                            return [];
                        })
                        : [];

                    const partsToSort = [
                        product.palabrasClave,
                        variant_category,
                        variant_vendor,
                        type_article,
                        linea,
                        ...customFieldDescriptions
                    ];

                    // Función para separar y filtrar las etiquetas
                    const splitAndFilter = (part) => {
                        if (part) {
                            const tags = part.split(',').map((tag) => tag.trim());
                            return tags.filter((tag) => tag !== '' && tag.toLowerCase() !== 'no aplica');
                        }
                        return [];
                    };

                    const allTags = partsToSort.flatMap(splitAndFilter);
                    const lowerCaseTags = allTags.map((tag) => tag.toLowerCase());
                    const uniqueTagsArray = [...new Set(lowerCaseTags)];
                    uniqueTagsArray.sort();
                    const sortedTags = uniqueTagsArray.join(', ');

                    console.log("isExportable:", isExportable);
                    if (isExportable) {
                        console.log('Si son exportables');

                        const priceFloat = parseFloat(variant_price);
                        const comparePrice = parseFloat(compare_price);
                        const compare_at_price = comparePrice > 0 ? comparePrice : null;

                        console.log(`SKU: ${variant_sku} | Price: ${priceFloat} | Compare at Price: ${compare_at_price}`);

                        // Asignar el tipo de producto según el valor de product.idlinea (1 = SERVICIO, 2 = PRODUCTO, 3 = INSUMO)
                        let product_type;
                        let template;
                        let requires_shipping;
                        let inventory_management;

                        if (all_products === true) {
                            console.log('Entra en IF');

                            product_type = "PRODUCTO";
                            template = "product";
                            requires_shipping = true;
                            inventory_management = "shopify";
                        } else {
                            switch (product.idlinea) {
                                case 1:
                                    product_type = "SERVICIO";
                                    template = "service";
                                    requires_shipping = false;
                                    inventory_management = 'manual';
                                    break;
                                case 2:
                                    product_type = "PRODUCTO";
                                    template = "product";
                                    requires_shipping = true;
                                    inventory_management = "shopify";
                                    break;
                                case 3:
                                    product_type = "INSUMO";
                                    template = "supply";
                                    requires_shipping = true;
                                    inventory_management = "shopify";
                                    break;
                                default:
                                    product_type = "OTRO";
                                    template = "product";
                                    requires_shipping = true;
                                    inventory_management = "shopify";
                            }
                        }

                        return {
                            user_id: user_id,
                            title: (product.descripcion || '').trimRight(),
                            description: product.descripcionalterna,
                            vendor: variant_vendor,
                            product_type: product_type.charAt(0).toUpperCase() + product_type.slice(1).toLowerCase(),
                            template: template.charAt(0).toUpperCase() + template.slice(1).toLowerCase(),
                            status: "draft",
                            published_scope: "global",
                            tags: sortedTags,
                            discount: discount,
                            category: variant_category,
                            line: linea,
                            type: type_article,
                            published: true,
                            variants: [
                                {
                                    title: "Default Title",
                                    option1: "Default Title",
                                    price: priceFloat,
                                    sku: variant_sku,
                                    barcode: product.codigo,
                                    requires_shipping: requires_shipping,
                                    inventory_policy: "deny",
                                    compare_at_price: compare_at_price,
                                    inventory_management: inventory_management,
                                    fulfillment_service: "manual",
                                    inventory_quantity: inventory,
                                    taxable: "true",
                                    weight: '',
                                    weight_unit: '',
                                }
                            ]
                        };
                    } else {
                        return null;
                    }
                }).filter(product => product !== null);

            // Limitar a solo los primeros dos productos
            const selectedData = transformedProducts.slice(0, 1000000);

            const incomingSkus = selectedData.map(item => item.variants[0].sku);

            console.log('SKUS que vienen', incomingSkus);

            const defaultPriceList = await db.price_list.findOne({
                where: { user_id, default: true },
            });

            const outdatedProducts = await db.product.findAll({
                where: {
                    user_id,
                    status: { [Op.not]: 'archived' },
                    '$variants.sku$': { [Op.notIn]: incomingSkus },
                },
                include: [{ model: db.variant }],
            });

            for (const product of outdatedProducts) {
                for (const variant of product.variants) {
                    // Crea un registro en el log para cada variante
                    await db.change_log.create({
                        product_id: product.id,
                        variant_id: variant.id, // Guarda el ID de la variante
                        price_list_id: defaultPriceList.id,
                        field: 'status',
                        oldValue: product.status,
                        newValue: 'archived',
                        state: 'update',
                    });
                }
                // Actualiza el estado del producto
                product.status = 'archived';
                await product.save();
            }

            const allProcessedItems = [];

            // Guardar o actualizar los productos y sus variantes
            for (const item of selectedData) {

                //console.log("Item antes de buscar variante:", item);

                const variant = await db.variant.findOne({
                    where: { sku: item.variants[0].sku },
                    include: [{ model: db.product, where: { user_id } }],
                });

                if (!variant) {
                    console.log('Entra en no hay variante');

                    // Crear producto y variante
                    const newProduct = await db.product.create({
                        title: item.title,
                        user_id: item.user_id,
                        product_type: item.product_type,
                        descripcion: item.description,
                        vendor: item.vendor,
                        template: item.template,
                        status: 'draft',
                        tags: item.tags,
                        category: item.category,
                        line: item.line,
                        type: item.type,
                    });

                    const newVariant = await db.variant.create({
                        product_id: newProduct.id,
                        user_id: newProduct.user_id,
                        title: 'Default Title',
                        option_1: 'Default Title',
                        sku: item.variants[0].sku,
                        barcode: item.variants[0].barcode,
                        requires_shipping: item.variants[0].requires_shipping,
                        inventory_policy: item.variants[0].inventory_policy,
                        inventory_quantity: item.variants[0].inventory_quantity,
                        inventory_management: item.variants[0].inventory_management,
                        fulfillment_service: item.variants[0].fulfillment_service,
                        taxable: item.variants[0].taxable,
                        tax_percentage: null,
                        weight: null,
                        weight_unit: '',
                    });

                    await db.change_log.create({
                        product_id: newProduct.id,
                        variant_id: newVariant.id,
                        field: null,
                        oldValue: null,
                        newValue: JSON.stringify({
                            product: {
                                title: newProduct.title,
                                product_type: newProduct.product_type,
                            },
                            variant: {
                                sku: newVariant.sku,
                            },
                        }),
                        state: 'create', // Estado de creación
                    });

                    // Asignar precios en todas las listas de precios
                    const priceLists = await db.price_list.findAll({
                        where: { user_id },
                    });

                    for (const priceList of priceLists) {
                        await db.price.create({
                            variant_id: newVariant.id,
                            price_list_id: priceList.id,
                            price: item.variants[0].price,
                            compare_at_price: item.variants[0].compare_at_price,
                            currency: 'COP',
                            createdAt: new Date(),
                            updatedAt: new Date(),
                        });
                    }

                    allProcessedItems.push(newProduct);
                    continue;
                }

                console.log('Entra en si hay variante');


                const existingProduct = variant.product;

                // Actualizar precios en la lista de precios predeterminada
                const defaultPriceList = await db.price_list.findOne({
                    where: { user_id, default: true },
                });

                if (existingProduct.status === 'archived') {
                    await db.change_log.create({
                        product_id: existingProduct.id,
                        variant_id: variant.id,
                        field: 'status',
                        oldValue: 'archived',
                        newValue: 'draft',
                        state: 'update',
                    });
                    existingProduct.status = 'draft';
                    await existingProduct.save();
                }

                if (variant.inventory_quantity !== item.variants[0].inventory_quantity) {
                    await db.change_log.create({
                        product_id: existingProduct.id,
                        variant_id: variant.id,
                        field: 'inventory_quantity',
                        oldValue: variant.inventory_quantity,
                        newValue: item.variants[0].inventory_quantity,
                        state: 'update',
                    });

                    // Actualizar la cantidad en la base de datos
                    variant.inventory_quantity = item.variants[0].inventory_quantity;

                    await variant.save(); // Guarda los cambios en la base de datos
                }


                if (defaultPriceList) {
                    const existingPrice = await db.price.findOne({
                        where: { variant_id: variant.id, price_list_id: defaultPriceList.id },
                    });

                    //console.log('PRECIO EXISTENTE:', existingPrice);

                    if (existingPrice) {
                        console.log('entra en if');

                        const changes = [];

                        if (parseFloat(existingPrice.price).toFixed(2) !== parseFloat(item.variants[0].price).toFixed(2)) {
                            changes.push({
                                field: 'price',
                                oldValue: existingPrice.price,
                                newValue: item.variants[0].price,
                            });
                            existingPrice.price = item.variants[0].price;
                        }

                        if (parseFloat(existingPrice.compare_at_price).toFixed(2) !== parseFloat(item.variants[0].compare_at_price).toFixed(2)
                        ) {
                            console.log('If del guardado de compare_at_price')
                            changes.push({
                                field: 'compare_at_price',
                                oldValue: existingPrice.compare_at_price,
                                newValue: item.variants[0].compare_at_price,
                            });
                            existingPrice.compare_at_price = item.variants[0].compare_at_price;
                        }

                        if (changes.length > 0) {
                            await Promise.all(
                                changes.map((change) =>
                                    db.change_log.create({
                                        product_id: existingProduct.id,
                                        variant_id: variant.id,
                                        price_list_id: defaultPriceList.id,
                                        field: change.field,
                                        oldValue: change.oldValue,
                                        newValue: change.newValue,
                                        state: 'update'
                                    })
                                )
                            );

                            existingPrice.updatedAt = new Date();
                            await existingPrice.save();
                        }
                    } else {
                        await db.price.create({
                            variant_id: variant.id,
                            price_list_id: defaultPriceList.id,
                            price,
                            compare_at_price: compareAtPrice,
                            currency: 'COP',
                            createdAt: new Date(),
                            updatedAt: new Date(),
                        });
                    }
                }

                const changes = [];

                if (existingProduct.title !== item.title) {
                    changes.push({
                        field: 'title',
                        oldValue: existingProduct.title,
                        newValue: item.title,
                    });
                    existingProduct.title = item.title;
                }

                if (changes.length > 0) {
                    await Promise.all(
                        changes.map((change) =>
                            db.change_log.create({
                                product_id: existingProduct.id,
                                variant_id: variant.id,
                                field: change.field,
                                oldValue: change.oldValue,
                                newValue: change.newValue,
                                state: 'update'
                            })
                        )
                    );
                }

                await existingProduct.save();
                await variant.save();

                allProcessedItems.push(existingProduct);

            }
        }

        res.status(200).json({ message: "Importación exitosa" });
    } catch (error) {
        console.error("Error al importar datos:", error);
        res.status(500).json({ error: "Error al importar datos." });
    }
};

exports.importShopify = async (req, res, next) => {
    console.log('Llama a la función de importar productos desde Shopify');

    const { user_id } = req.params || req.body;

    console.log('ID del usuario:', user_id);

    try {
        // Buscar credenciales de Shopify para el usuario
        const credentials = await db.credential.findOne({ where: { user_id } });

        if (!credentials) {
            return res.status(404).json({ error: 'No se encontraron credenciales para el usuario especificado.' });
        }

        const { shopify_domain, token_shopify } = credentials;

        console.log(shopify_domain);
        console.log(token_shopify);

        if (!shopify_domain || !token_shopify) {
            return res.status(400).json({ error: 'Las credenciales de Shopify están incompletas.' });
        }

        let shopifyApiUrl = `https://${shopify_domain}.myshopify.com/admin/api/2023-07/products.json`;
        const productsFromShopify = [];

        console.log(shopifyApiUrl);

        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        // Manejar la paginación para traer todos los productos
        while (shopifyApiUrl) {
            try {
                const response = await axios.get(shopifyApiUrl, {
                    headers: {
                        'X-Shopify-Access-Token': token_shopify.trim(),
                    },
                });

                if (response.data && response.data.products) {
                    productsFromShopify.push(...response.data.products);
                }

                const linkHeader = response.headers['link'];
                const nextLinkMatch = linkHeader && linkHeader.match(/<([^>]+)>; rel="next"/);
                shopifyApiUrl = nextLinkMatch ? nextLinkMatch[1] : null;

                // Respeta el límite de 2 llamadas por segundo
                await delay(500);
            } catch (error) {
                console.error('Error al procesar la página:', error.message);
                break; // O intenta reintentar según el tipo de error
            }
        }

        if (!productsFromShopify || productsFromShopify.length === 0) {
            return res.status(200).json({ message: 'No se encontraron productos en Shopify.' });
        }

        const incomingSkus = productsFromShopify.flatMap(product => product.variants.map(variant => variant.sku));

        const allProcessedItems = [];

        for (const shopifyProduct of productsFromShopify) {

            const existingChannelProduct = await db.channel_product.findOne({
                where: {
                    ecommerce_id: shopifyProduct.id,
                    channel_id: 1,  // Asegúrate de que este sea el canal correcto (Shopify)
                },
                include: [{
                    model: db.product,
                    where: { user_id }
                }],
            });

            const existingProduct = existingChannelProduct?.product;


            //console.log(shopifyProduct);

            if (!existingProduct) {
                console.log('Producto no encontrado en la base de datos, creando nuevo.');

                // Crear producto
                const newProduct = await db.product.create({
                    title: shopifyProduct.title,
                    user_id,
                    status: shopifyProduct.status,
                    description: shopifyProduct.body_html || '',
                    product_type: shopifyProduct.product_type || '',
                    tags: shopifyProduct.tags || '',
                    vendor: shopifyProduct.vendor || '',
                });

                const optionNamesByPosition = {};
                if (Array.isArray(shopifyProduct.options)) {
                    shopifyProduct.options.forEach(option => {
                        optionNamesByPosition[`variant_${option.position}`] = option.name;
                    });
                }


                // Crear variantes
                const variantMap = [];
                for (const variant of shopifyProduct.variants) {
                    const newVariant = await db.variant.create({
                        product_id: newProduct.id,
                        user_id: newProduct.user_id,
                        sku: variant.sku,
                        title: variant.title,
                        option_1: variant.option1,
                        option_2: variant.option2,
                        option_3: variant.option3,
                        barcode: variant.barcode,
                        variant_shopify_id: variant.id,
                        requires_shipping: variant.requires_shipping,
                        inventory_policy: variant.inventory_policy,
                        inventory_quantity: variant.inventory_quantity,
                        inventory_item_shopify_id: variant.inventory_item_id,
                        inventory_management: variant.inventory_management,
                        fulfillment_service: variant.fulfillment_service,
                        taxable: variant.taxable,
                        weight: variant.weight,
                        weight_unit: variant.weight_unit,
                        price: variant.price,

                        variant_1: optionNamesByPosition.variant_1 || null,
                        variant_2: optionNamesByPosition.variant_2 || null,
                        variant_3: optionNamesByPosition.variant_3 || null,
                    });
                    // Vincular variantes creadas a sus IDs
                    variantMap.push({ shopifyVariantId: variant.id, dbVariantId: newVariant.id });
                }


                // Asignar precios en todas las listas de precios
                const priceLists = await db.price_list.findAll({
                    where: { user_id },
                });

                for (const priceList of priceLists) {
                    for (const variant of shopifyProduct.variants) {
                        // Buscar el ID de la variante creada
                        const dbVariantId = variantMap.find(v => v.shopifyVariantId === variant.id)?.dbVariantId;

                        if (dbVariantId) {
                            await db.price.create({
                                variant_id: dbVariantId,
                                price_list_id: priceList.id,
                                price: variant.price,
                                compare_at_price: variant.compare_at_price,
                                currency: 'COP',
                                createdAt: new Date(),
                                updatedAt: new Date(),
                            });
                        }
                    }
                }

                try {
                    console.log('Creando registro en channel_product');

                    if (!shopifyProduct.id) {
                        console.error('El ID de Shopify no está disponible para este producto.');
                        return; // Detener la ejecución si no hay ID
                    }

                    const newChannelProduct = await db.channel_product.create({
                        product_id: newProduct.id,
                        channel_id: 1,  // Verifica si este valor es correcto
                        ecommerce_id: shopifyProduct.id,
                    });
                    console.log('Registro creado en channel_product', newChannelProduct);
                } catch (err) {
                    console.error('Error al guardar el registro en channel_product:', err);
                }

                allProcessedItems.push(newProduct);
                continue;
            }

            console.log('Producto existente encontrado, actualizando. ');

        }

        res.status(200).json({
            message: 'Productos procesados correctamente',
            products: allProcessedItems,
        });
    } catch (error) {
        console.error('Error al importar productos desde Shopify:', error);

        if (error.isAxiosError) {
            return res.status(500).json({ error: 'Error en la solicitud a la API de Shopify.' });
        }

        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};

exports.importShopifySecond = async (req, res, next) => {
    console.log('🛠️ Iniciando importación desde el segundo Shopify...');

    const { user_id } = req.params || req.body;
    console.log('🔎 ID del usuario recibido:', user_id);

    try {
        const credentials = await db.credential.findOne({ where: { user_id } });

        if (!credentials || !credentials.shopify_domain_2 || !credentials.token_shopify_2) {
            console.log('❌ Credenciales incompletas o no encontradas.');
            return res.status(400).json({ error: 'Credenciales de Shopify 2 no encontradas o incompletas.' });
        }

        const { shopify_domain_2, token_shopify_2 } = credentials;
        console.log('🔐 Credenciales recibidas:', { shopify_domain_2, token_shopify_2: '****' });

        let shopifyApiUrl = `https://${shopify_domain_2}.myshopify.com/admin/api/2023-07/products.json`;
        const productsFromShopify2 = [];
        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        while (shopifyApiUrl) {
            try {
                const response = await axios.get(shopifyApiUrl, {
                    headers: {
                        'X-Shopify-Access-Token': token_shopify_2.trim(),
                    },
                });

                console.log('📦 Respuesta recibida de Shopify:');
                console.log('Status Code:', response.status);
                console.log('Productos en esta página:', response.data?.products?.length);
                console.log('URL siguiente (paginación):', shopifyApiUrl);

                if (response.data?.products) {
                    productsFromShopify2.push(...response.data.products);
                }

                const linkHeader = response.headers['link'];
                const nextLinkMatch = linkHeader && linkHeader.match(/<([^>]+)>; rel="next"/);
                shopifyApiUrl = nextLinkMatch ? nextLinkMatch[1] : null;

                await delay(500);
            } catch (error) {
                console.error('❌ Error al procesar la página de Shopify:', error.message);
                break;
            }
        }

        console.log('🧮 Total productos obtenidos de Shopify 2:', productsFromShopify2.length);

        if (!productsFromShopify2.length) {
            return res.status(200).json({ message: 'No se encontraron productos en Shopify 2.' });
        }

        const allLinkedProducts = [];
        let updatedCount = 0;
        let createdCount = 0;

        for (const shopifyProduct of productsFromShopify2) {
            console.log('🔄 Procesando producto Shopify ID:', shopifyProduct.id);

            for (const variant of shopifyProduct.variants || []) {
                const sku = variant.sku;
                if (!sku) {
                    console.log('⚠️ Variante sin SKU. Omitiendo.');
                    continue;
                }

                console.log('🔍 Buscando variante en base de datos con SKU:', sku);

                const dbVariant = await db.variant.findOne({
                    where: {
                        sku,
                        user_id,
                    },
                    include: [{
                        model: db.product,
                        required: true,
                        where: { user_id },
                    }],
                });

                if (dbVariant) {
                    console.log('✔️ Variante encontrada en la BD para SKU:', sku);

                    const existingChannel = await db.channel_product.findOne({
                        where: {
                            product_id: dbVariant.product_id,
                            channel_id: 1,
                        },
                    });

                    if (existingChannel) {
                        if (!existingChannel.ecommerce_id_2) {
                            console.log(`✏️ Actualizando ecommerce_id_2 en producto ID: ${dbVariant.product_id}`);

                            try {
                                await existingChannel.update({
                                    ecommerce_id_2: BigInt(shopifyProduct.id),
                                });

                                allLinkedProducts.push({
                                    sku,
                                    product_id: dbVariant.product_id,
                                    ecommerce_id_2: shopifyProduct.id,
                                    action: 'updated',
                                });

                                updatedCount++;
                                console.log('✅ Registro actualizado:', existingChannel.id);
                            } catch (err) {
                                console.error('❌ Error al actualizar channel_product:', err);
                            }
                        } else {
                            console.log('ℹ️ ecommerce_id_2 ya existe, no se actualiza.');
                        }
                    } else {
                        console.log(`🆕 Creando nuevo registro para producto ID: ${dbVariant.product_id}`);

                        try {
                            const newChannel = await db.channel_product.create({
                                product_id: dbVariant.product_id,
                                channel_id: 1,
                                ecommerce_id_2: BigInt(shopifyProduct.id),
                            });

                            allLinkedProducts.push({
                                sku,
                                product_id: dbVariant.product_id,
                                ecommerce_id_2: shopifyProduct.id,
                                action: 'created',
                            });

                            createdCount++;
                            console.log('✅ Registro nuevo creado en channel_product:', newChannel.id);
                        } catch (err) {
                            console.error('❌ Error al crear nuevo channel_product:', err);
                        }
                    }

                    const needsUpdate = (
                        dbVariant.inventory_item_shopify_id_2 !== variant.inventory_item_id ||
                        dbVariant.variant_shopify_id_2 !== variant.id
                    );

                    if (needsUpdate) {
                        try {
                            await dbVariant.update({
                                inventory_item_shopify_id_2: variant.inventory_item_id,
                                variant_shopify_id_2: variant.id,
                            });
                            console.log(`📦 Actualizados campos inventory_item_id_2 y variant_shopify_id_2 para SKU: ${sku}`);
                        } catch (err) {
                            console.error('❌ Error al actualizar campos en variant:', err);
                        }
                    } else {
                        console.log(`ℹ️ Campos inventory_item_id_2 y variant_shopify_id_2 ya están actualizados para SKU: ${sku}`);
                    }


                } else {
                    console.log(`❌ No se encontró variante en BD para SKU: ${sku}`);
                }
            }
        }

        res.status(200).json({
            message: 'Productos de Shopify 2 procesados correctamente',
            total_actualizados: updatedCount,
            total_creados: createdCount,
            productos_vinculados: allLinkedProducts,
        });

    } catch (error) {
        console.error('❌ Error inesperado al importar productos desde Shopify 2:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};


exports.updateVariantImages = async (req, res) => {
    console.log('Llamando a la función de actualizar imágenes de variantes desde Shopify');

    const { user_id } = req.params || req.body;

    try {
        // Buscar credenciales de Shopify para el usuario
        const credentials = await db.credential.findOne({ where: { user_id } });

        if (!credentials) {
            return res.status(404).json({ error: 'No se encontraron credenciales para el usuario especificado.' });
        }

        const { shopify_domain, token_shopify } = credentials;

        if (!shopify_domain || !token_shopify) {
            return res.status(400).json({ error: 'Las credenciales de Shopify están incompletas.' });
        }

        let shopifyApiUrl = `https://${shopify_domain}.myshopify.com/admin/api/2023-07/products.json`;
        const productsFromShopify = [];

        console.log(shopifyApiUrl);

        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        while (shopifyApiUrl) {
            try {
                const response = await axios.get(shopifyApiUrl, {
                    headers: {
                        'X-Shopify-Access-Token': token_shopify
                    },
                });

                if (response.data && response.data.products) {
                    productsFromShopify.push(...response.data.products);
                }

                const linkHeader = response.headers['link'];
                const nextLinkMatch = linkHeader && linkHeader.match(/<([^>]+)>; rel="next"/);
                shopifyApiUrl = nextLinkMatch ? nextLinkMatch[1] : null;

                await delay(500);
            } catch (error) {
                console.error('Error al procesar la página:', error.message);
                break;
            }
        }

        if (!productsFromShopify.length) {
            return res.status(200).json({ message: 'No se encontraron productos en Shopify.' });
        }

        for (const shopifyProduct of productsFromShopify) {
            for (const shopifyVariant of shopifyProduct.variants) {
                const existingVariant = await db.variant.findOne({
                    where: { sku: shopifyVariant.sku, user_id },
                    include: [db.variant_image]
                });

                if (existingVariant) {
                    await db.variant_image.destroy({ where: { variant_id: existingVariant.id } });

                    let imageUrl = null;

                    // Intentar obtener la imagen de la variante
                    if (shopifyVariant.image_id) {
                        imageUrl = shopifyProduct.images.find(img => img.id === shopifyVariant.image_id)?.src;
                    }

                    // Si la variante no tiene imagen, usar la imagen principal del producto
                    if (!imageUrl && shopifyProduct.image) {
                        imageUrl = shopifyProduct.image.src;
                    }

                    // Si se encontró una imagen, guardarla en la base de datos
                    if (imageUrl) {
                        await db.variant_image.create({
                            variant_id: existingVariant.id,
                            image_url: imageUrl
                        });
                    }
                }
            }
        }

        res.status(200).json({ message: 'Imágenes de variantes actualizadas correctamente.' });
    } catch (error) {
        console.error('Error al actualizar imágenes de variantes:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.autoImport = async function () {
    console.log('Entra en la función de autoimportar');

    try {
        // Obtener todos los usuarios con sync_status = 1
        const usersToSync = await db.sync_parameter.findAll({
            where: { sync_status: 1 },
            attributes: ['user_id'],
        });

        // Extraer los user_id de los usuarios habilitados para sincronización
        const userIdsToSync = usersToSync.map((user) => user.user_id);

        if (userIdsToSync.length === 0) {
            console.log('No hay usuarios habilitados para sincronización.');
            return;
        }

        // Obtener las credenciales de los usuarios habilitados para sincronización
        const credentials = await db.credential.findAll({
            where: { user_id: userIdsToSync },
            attributes: ['user_id', 'product_main'], // Incluir product_main en los atributos
        });

        if (!credentials || credentials.length === 0) {
            console.log('No hay credenciales disponibles para importar datos.');
            return;
        }

        for (const credential of credentials) {
            const { user_id, product_main } = credential;

            console.log('ID del usuario:', user_id, 'Product Main:', product_main);

            const req = {
                body: { user_id },
            };
            const res = {
                status: (code) => ({
                    json: (response) => {
                        if (code === 200) {
                            console.log(
                                `Datos importados exitosamente para el usuario con ID ${user_id}.`
                            );
                        } else {
                            console.error(
                                `Error al importar datos para el usuario con ID ${user_id}:`,
                                response.error
                            );
                        }
                    },
                }),
            };

            try {
                // Determinar qué función llamar basado en product_main
                if (product_main === 1) {
                    console.log('Llamando a importSerpi');
                    await exports.importSerpi(req, res);
                } else if (product_main === 2) {
                    console.log('Llamando a importHistoweb');
                    await exports.importHistoweb(req, res);
                } else {
                    console.warn(`Valor inesperado de product_main: ${product_main}`);
                }
            } catch (error) {
                console.error(
                    `Error al procesar al usuario con ID ${user_id}:`,
                    error.message
                );
            }
        }
    } catch (error) {
        console.error('Error al obtener credenciales:', error.message);
    }
};

const ExcelJS = require('exceljs');

exports.exportToExcel = async (req, res) => {
    try {
        console.log('Generando archivo Excel...');

        const { user_id } = req.params;
        const credentials = await db.credential.findOne({ where: { user_id } });

        if (!credentials) {
            return res.status(404).json({ error: 'Credenciales no encontradas.' });
        }

        const { token_histoweb, url_histoweb_products, url_histoweb_services } = credentials;

        const urls = [url_histoweb_products, url_histoweb_services].filter(Boolean);
        const encryptedText = getEncryptedText(token_histoweb);

        const responses = await Promise.all(
            urls.map((url) =>
                axios.get(url, { headers: { 'ApiSignature': encryptedText } }).then((response) => ({
                    data: response.data.response_body,
                    type: url === url_histoweb_products ? 'product' : 'service',
                }))
            )
        );

        const allData = responses.flatMap(({ data, type }) =>
            data.map((item) => ({
                SKU: item.sku,
                Nombre: item.name,
                Tipo: type === 'product' ? 'Producto' : 'Servicio',
                Precio: item.discount_price,
                Precio_Regular: item.regular_price,
                Stock: item.stock_quantity,
            }))
        );

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Productos y Servicios');

        worksheet.columns = [
            { header: 'SKU', key: 'SKU', width: 15 },
            { header: 'Nombre', key: 'Nombre', width: 30 },
            { header: 'Tipo', key: 'Tipo', width: 15 },
            { header: 'Precio', key: 'Precio', width: 15 },
            { header: 'Precio Regular', key: 'Precio_Regular', width: 15 },
            { header: 'Stock', key: 'Stock', width: 10 },
        ];

        worksheet.addRows(allData);

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="productos_servicios.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Length', Buffer.byteLength(await workbook.xlsx.writeBuffer()));

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error('Error al generar el Excel:', error);
        res.status(500).json({ error: 'Error al generar el archivo Excel' });
    }
};

exports.costImport = async (req, res) => {
    const { user_id } = req.params || req.body;

    try {
        const credentials = await db.credential.findOne({ where: { user_id } });
        if (!credentials) {
            return res.status(404).json({ error: 'Credenciales de Shopify no encontradas.' });
        }

        const { shopify_domain, token_shopify } = credentials;

        const variants = await db.variant.findAll({
            where: { user_id },
            attributes: ['id', 'inventory_item_shopify_id']
        });

        const inventoryItemIds = variants
            .map(v => v.inventory_item_shopify_id)
            .filter(id => !!id); // Filtrar nulos o undefined

        const chunkSize = 50;
        const chunks = [];

        for (let i = 0; i < inventoryItemIds.length; i += chunkSize) {
            chunks.push(inventoryItemIds.slice(i, i + chunkSize));
        }

        for (const chunk of chunks) {
            const url = `https://${shopify_domain}.myshopify.com/admin/api/2023-10/inventory_items.json?ids=${chunk.join(',')}`;
            const response = await axios.get(url, {
                headers: {
                    'X-Shopify-Access-Token': token_shopify.trim(),
                }
            });

            const inventoryItems = response.data.inventory_items;

            for (const item of inventoryItems) {
                const cost = parseFloat(item.cost || 0);

                const variant = variants.find(v => v.inventory_item_shopify_id === item.id);
                if (!variant) continue;

                const prices = await db.price.findAll({
                    where: { variant_id: variant.id }
                });

                for (const price of prices) {
                    const priceValue = parseFloat(price.price || 0);
                    const compare = parseFloat(price.compare_at_price || 0);
                    const discount = (compare > priceValue && compare > 0)
                        ? parseFloat((((compare - priceValue) / compare) * 100).toFixed(2))
                        : 0;
                    const tier = await productsFunctions.tierCalculate(cost, compare);

                    await price.update({
                        cost,
                        discount,
                        tier,
                    });
                }
            }
        }

        res.status(200).json({ message: 'Costos, descuentos y tiers actualizados con éxito.' });

    } catch (error) {
        console.error('Error al importar costos desde Shopify:', error.message);
        res.status(500).json({ error: 'Error interno al importar costos.' });
    }
};


exports.updateInventoryByLocation = async (req, res) => {
    const { user_id } = req.params || req.body;
    const LOCATION_ID = '94784618772'; // <-- Reemplaza con tu ID de location

    try {
        const credentials = await db.credential.findOne({ where: { user_id } });
        if (!credentials) {
            return res.status(404).json({ error: 'Credenciales de Shopify no encontradas.' });
        }

        const { shopify_domain, token_shopify } = credentials;

        // Paso 1: Obtener todas las variantes del usuario
        const variants = await db.variant.findAll({
            where: { user_id },
            attributes: ['id', 'variant_shopify_id', 'inventory_item_shopify_id']
        });

        const inventoryItemIds = variants
            .map(v => v.inventory_item_shopify_id)
            .filter(id => !!id);

        // Paso 2: Dividir en chunks de máximo 100
        const chunkSize = 100;
        let totalUpdates = 0;

        for (let i = 0; i < inventoryItemIds.length; i += chunkSize) {
            const idsChunk = inventoryItemIds.slice(i, i + chunkSize).join(',');

            const url = `https://${shopify_domain}.myshopify.com/admin/api/2023-10/inventory_levels.json?inventory_item_ids=${idsChunk}&location_ids=${LOCATION_ID}`;

            const response = await axios.get(url, {
                headers: {
                    'X-Shopify-Access-Token': token_shopify.trim()
                }
            });

            const levels = response.data.inventory_levels;

            for (const level of levels) {
                const variant = variants.find(v => v.inventory_item_shopify_id === level.inventory_item_id);
                if (variant) {
                    await db.variant.update(
                        { inventory_quantity: level.available },
                        { where: { variant_shopify_id: variant.variant_shopify_id } }
                    );
                    totalUpdates++;
                }
            }
        }

        res.status(200).json({ message: `Inventario actualizado con éxito para ${totalUpdates} variantes.` });

    } catch (error) {
        console.error('Error al actualizar inventario:', error.message);
        res.status(500).json({ error: 'Error interno al actualizar inventario.' });
    }
};



exports.forceUpdateLog = async (req, res) => {
    const shopifyHeader = req.get('X-Shopify-Shop-Domain');

    try {
        if (!shopifyHeader) {
            return res.status(400).send({ message: 'Encabezado X-Shopify-Shop-Domain requerido.' });
        }

        const result = await productsFunctions.forceLogProductChanges(shopifyHeader);
        return res.status(200).send(result);

    } catch (error) {
        console.error('Error en cambio forzado:', error);
        return res.status(500).send({ error: error.message });
    }
};


exports.updateInventoryItemIds = async (req, res) => {
    const { user_id, variants, shopifyProduct } = req.body;

    if (!user_id || !Array.isArray(variants)) {
        return res.status(400).json({ error: 'Faltan parámetros requeridos: user_id y variants.' });
    }

    // Extraer nombres de opciones por posición
    const optionNamesByPosition = {};
    if (Array.isArray(shopifyProduct?.options)) {
        shopifyProduct.options.forEach(option => {
            optionNamesByPosition[`variant_${option.position}`] = option.name;
        });
    }

    try {
        let updatedCount = 0;

        for (const variant of variants) {
            const { variant_shopify_id, inventory_item_shopify_id } = variant;

            if (!variant_shopify_id || !inventory_item_shopify_id) continue;

            const [updated] = await db.variant.update(
                {
                    inventory_item_shopify_id,
                    option_1: variant.option1,
                    option_2: variant.option2,
                    option_3: variant.option3,
                    variant_1: optionNamesByPosition.variant_1 || null,
                    variant_2: optionNamesByPosition.variant_2 || null,
                    variant_3: optionNamesByPosition.variant_3 || null,
                },
                {
                    where: {
                        variant_shopify_id,
                        user_id
                    }
                }
            );

            if (updated > 0) {
                updatedCount += 1;
            }
        }

        return res.status(200).json({
            message: `${updatedCount} variantes actualizadas con éxito.`,
        });
    } catch (error) {
        console.error('Error al actualizar inventory_item_shopify_id:', error);
        return res.status(500).json({ error: 'Error interno del servidor al actualizar variantes.' });
    }
};


exports.syncInventoryItemIdsFromShopify = async (req, res) => {
    const user_id = req.params.user_id || req.body.user_id;

    if (!user_id) {
        return res.status(400).json({ error: 'Falta user_id' });
    }

    try {
        // Obtener credenciales
        const credentials = await db.credential.findOne({ where: { user_id } });

        if (!credentials) {
            return res.status(404).json({ error: 'Credenciales no encontradas' });
        }

        const { token_shopify, shopify_domain } = credentials;
        const baseUrl = `https://${shopify_domain}.myshopify.com/admin/api/2023-07/products.json`;

        const response = await axios.get(baseUrl, {
            headers: {
                'X-Shopify-Access-Token': token_shopify,
                'Content-Type': 'application/json'
            }
        });

        const products = response.data.products;
        let updatedCount = 0;

        for (const product of products) {
            // Mapear nombres de opciones por posición
            const optionNamesByPosition = {};
            if (Array.isArray(product.options)) {
                product.options.forEach(option => {
                    optionNamesByPosition[`variant_${option.position}`] = option.name;
                });
            }

            for (const variant of product.variants) {
                const variant_shopify_id = variant.id;
                const inventory_item_shopify_id = variant.inventory_item_id;

                if (!variant_shopify_id || !inventory_item_shopify_id) continue;

                const [updated] = await db.variant.update(
                    {
                        inventory_item_shopify_id,
                        sku: variant.sku,
                        option_1: variant.option1 || null,
                        option_2: variant.option2 || null,
                        option_3: variant.option3 || null,
                        variant_1: optionNamesByPosition.variant_1 || null,
                        variant_2: optionNamesByPosition.variant_2 || null,
                        variant_3: optionNamesByPosition.variant_3 || null,
                    },
                    {
                        where: {
                            variant_shopify_id,
                            user_id
                        }
                    }
                );

                if (updated > 0) {
                    updatedCount++;
                }
            }
        }

        return res.status(200).json({
            message: `${updatedCount} variantes actualizadas con éxito.`
        });

    } catch (error) {
        console.error('Error en la sincronización:', error?.response?.data || error.message);
        return res.status(500).json({ error: 'Error interno del servidor' });
    }
};



exports.autoImportShopifySecondForUser10 = async function () {
    console.log('🛠️ Iniciando autoimportación para Shopify 2 del usuario 10...');

    const user_id = 10;

    try {
        // Obtener credenciales del usuario 10
        const credential = await db.credential.findOne({
            where: { user_id },
            attributes: ['user_id', 'shopify_domain_2', 'token_shopify_2'],
        });

        if (!credential || !credential.shopify_domain_2 || !credential.token_shopify_2) {
            console.log('❌ Credenciales incompletas o no encontradas para el usuario 10.');
            return;
        }

        const req = {
            body: { user_id },
        };
        const res = {
            status: (code) => ({
                json: (response) => {
                    if (code === 200) {
                        console.log(`✅ Productos importados exitosamente para el usuario con ID ${user_id}.`);
                    } else {
                        console.error(`❌ Error al importar productos para el usuario con ID ${user_id}:`, response.error);
                    }
                },
            }),
        };

        console.log('🚀 Llamando a importShopifySecond para el usuario 10...');
        await exports.importShopifySecond(req, res);

    } catch (error) {
        console.error('❌ Error durante la autoimportación para el usuario 10:', error.message);
    }
};

exports.updateStatus = async (req, res) => {
    console.log('Llama a la función de importar productos desde Shopify');

    const { user_id } = req.params || req.body;
    if (!user_id) return res.status(400).json({ error: 'Falta user_id' });

    try {
        const credentials = await db.credential.findOne({ where: { user_id } });
        if (!credentials) return res.status(404).json({ error: 'No se encontraron credenciales para el usuario especificado.' });

        const { shopify_domain, token_shopify } = credentials;
        if (!shopify_domain || !token_shopify) return res.status(400).json({ error: 'Credenciales incompletas.' });

        let shopifyApiUrl = `https://${shopify_domain}.myshopify.com/admin/api/2023-07/products.json`;
        const productsFromShopify = [];
        const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

        // Paginación
        while (shopifyApiUrl) {
            try {
                const response = await axios.get(shopifyApiUrl, {
                    headers: {
                        'X-Shopify-Access-Token': token_shopify.trim(),
                    },
                });

                if (response.data?.products) {
                    productsFromShopify.push(...response.data.products);
                }

                const linkHeader = response.headers['link'];
                const nextLinkMatch = linkHeader && linkHeader.match(/<([^>]+)>; rel="next"/);
                shopifyApiUrl = nextLinkMatch ? nextLinkMatch[1] : null;

                await delay(500);
            } catch (error) {
                console.error('Error al procesar la página:', error.message);
                break;
            }
        }

        if (!productsFromShopify.length) {
            return res.status(200).json({ message: 'No se encontraron productos en Shopify.' });
        }

        let updatedCount = 0;

        for (const shopifyProduct of productsFromShopify) {
            const existingChannelProduct = await db.channel_product.findOne({
                where: {
                    ecommerce_id: shopifyProduct.id,
                    channel_id: 1,
                },
                include: [{
                    model: db.product,
                    where: { user_id },
                }],
            });

            const existingProduct = existingChannelProduct?.product;

            if (existingProduct) {
                await db.product.update(
                    { status: shopifyProduct.status },
                    { where: { id: existingProduct.id } }
                );
                updatedCount++;
            }
        }

        res.status(200).json({
            message: `${updatedCount} productos actualizados correctamente.`,
        });

    } catch (error) {
        console.error('Error al importar productos desde Shopify:', error);
        res.status(500).json({ error: 'Error interno del servidor.' });
    }
};
