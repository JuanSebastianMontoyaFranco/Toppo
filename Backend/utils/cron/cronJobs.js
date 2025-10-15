const cron = require('node-cron');
const db = require('../../models');
const syncFunctions = require('../../functions/sync');
const { getProducts, getInventoryChanges } = require('../../controllers/productController');
const { send } = require('../../controllers/syncController');
const { autoImport, autoImportShopifySecondForUser10 } = require('../../controllers/importController');

// Ejecutar solo en entorno de producción
if (process.env.NODE_ENV === 'production') {
    // Cron job para sincronizar usuarios
    cron.schedule('* * * * *', async () => {
        try {
            const usersToSync = await db.sync_parameter.findAll({
                where: { sync_status: 1 },
                attributes: ['user_id', 'channels'],
            });

            console.log('USUARIOS A SINCRONIZAR:', usersToSync);

            for (const user of usersToSync) {
                const userId = user.user_id;
                const hasChannels = user.channels === true;

                console.log('Tiene más canales:', hasChannels);
                console.log('USUARIO:', userId);

                const createResult = await getProducts({ userId, channel: "", state: 'create', page: 1, limit: 300 });
                const updateResult = await getProducts({ userId, channel: 1, state: 'update', page: 1, limit: 100000 });

                const create = createResult.rows;
                const update = updateResult.rows;

                let updateInventory = [];

                if (hasChannels) {
                    console.log('Llamando a getInventoryChanges para el usuario:', userId);
                    const updateInventoryResult = await getInventoryChanges({ userId });
                    updateInventory = updateInventoryResult || [];
                }

                // Obtener credenciales una sola vez
                const userCredentials = await db.credential.findOne({ where: { user_id: userId } });

                if (!userCredentials) {
                    console.log(`No se encontraron credenciales para el usuario ${userId}`);
                    continue; // Pasar al siguiente usuario
                }

                const {
                    shopify_domain,
                    token_shopify,
                    shopify_domain_2,
                    token_shopify_2
                } = userCredentials.dataValues;

                // Registrar log general (independiente del tipo de sincronización)
                await syncFunctions.logSync(userId, 'Automatic');

                // Enviar productos para crear/actualizar si hay
                if (create.length > 0 || update.length > 0) {
                    console.log('DOMINIO ENVIADO:', shopify_domain);
                    console.log('TOKEN ENVIADO:', token_shopify);

                    await send({
                        body: {
                            create: create || [],
                            update: update || [],
                            shopify_domain: shopify_domain || '',
                            shopify_domain_2: shopify_domain_2 || '',
                            user_id: userId,
                            token_shopify: token_shopify || '',
                            token_shopify_2: token_shopify_2 || '',
                            fromCron: true,
                        },
                    });
                } else {
                    console.log(`No hay productos para actualizar para el usuario ${userId}`);
                }

                // Enviar inventario si corresponde
                if (hasChannels && updateInventory.length > 0) {
                    console.log(`Productos con inventario cambiado para usuario ${userId}: ${updateInventory.length}`);

                    await send({
                        body: {
                            updateInventory: updateInventory || [],
                            shopify_domain: shopify_domain || '',
                            shopify_domain_2: shopify_domain_2 || '',
                            user_id: userId,
                            token_shopify: token_shopify || '',
                            token_shopify_2: token_shopify_2 || '',
                            fromCron: true,
                        },
                    });
                } else if (!hasChannels) {
                    console.log(`Usuario ${userId} no tiene canales activos. No se sincroniza inventario.`);
                }
            }
        } catch (error) {
            console.error('Error en el cron job:', error);
        }
    });

    // Cron job para la importación automática
    cron.schedule('10 * * * *', () => {
        console.log('Ejecutando importación automática...');
        autoImport();
        autoImportShopifySecondForUser10();

    });
} else {
    console.log('Cron jobs no ejecutados: NODE_ENV no es "production".');
}
