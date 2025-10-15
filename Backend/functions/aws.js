const { SQSClient, SendMessageBatchCommand } = require('@aws-sdk/client-sqs');
require('dotenv').config({ path: '../.env' });

const sqsClient = new SQSClient({
    region: 'us-east-2',
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

async function sendToSQS(messages, DelaySeconds) {
    const params = {
        Entries: messages.map(m => ({
            Id: createHash(),
            DelaySeconds,
            MessageAttributes: {},
            MessageBody: m,
        })),
        QueueUrl: process.env.SQS_QUEUE_URL,
    };

    try {
        const data = await sqsClient.send(new SendMessageBatchCommand(params));
        //console.log('Success', data);
        return true;
    } catch (error) {
        console.log('Error', error);
        return false;
    }
}

async function recursiveEnqueue(products, shopify_domain, token_shopify, DelaySeconds) {
    console.log('Producto a encolar AWS:', JSON.stringify(products, null, 2));
    console.log('Dominio a encolar AWS', shopify_domain);
    console.log('Token a encolar AWS', token_shopify);

    console.log('Enqueuing...');
    const group = products.splice(0, 40);
    const message = {
        "operation": "create",
        "products": group,
        "shopify_domain": shopify_domain,
        "token_shopify": token_shopify
    };
    const succeed = await sendToSQS([JSON.stringify(message)], DelaySeconds);

    if (products.length > 0) {
        console.log('Creando');
        return recursiveEnqueue(products, shopify_domain, token_shopify, DelaySeconds + 32);
    } else {
        return succeed;
    }
}


const products = [
    {
        "id": 10605,
        "title": "ARAÑA DE CLUTCH AKT125 FLEX  \"CROWN",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17013,
                "sku": "1",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010124",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "0",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10606,
        "title": "ARAÑA DE CLUTCH CD-100 \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17014,
                "sku": "2",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010125",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "27305",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10607,
        "title": "ARANA DE CLUTCH AKT-125 CROWN",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17015,
                "sku": "3",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010127",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "40850",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10608,
        "title": "ARAÑA DE CLUTCH C110 WAVE \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17016,
                "sku": "4",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010128",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "24309",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10609,
        "title": "ARAÑA DE CLUTCH ACTIVE-110 \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17017,
                "sku": "5",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010129",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "24534",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10610,
        "title": "ARBOL DE LEVAS SPLENDOR \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17018,
                "sku": "6",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010139",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "20555",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10611,
        "title": "ARBOL DE LEVAS C100 WAVE \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17019,
                "sku": "7",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010140",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "25127",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10612,
        "title": "ARBOL DE LEVAS CBZ-160 \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17020,
                "sku": "8",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010141",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "31706",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10613,
        "title": "ARBOL DE LEVAS C-90CWR \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17021,
                "sku": "9",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010142",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "20555",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    },
    {
        "id": 10614,
        "title": "ARBOL DE LEVAS XR-200 \"CROWN\"",
        "vendor": "ANDINA",
        "product_type": "Producto",
        "tags": "andina, casa100, productos no fabricados, repuestos",
        "status": "draft",
        "variants": [
            {
                "variant_id": 17022,
                "sku": "10",
                "title": "Default Title",
                "variant_1": null,
                "option_1": "Default Title",
                "variant_2": null,
                "option_2": null,
                "variant_3": null,
                "option_3": null,
                "barcode": "100010143",
                "requires_shipping": true,
                "inventory_policy": "deny",
                "inventory_management": "shopify",
                "inventory_quantity": 0,
                "taxable": true,
                "tax_percentage": null,
                "images": [],
                "price": "38137",
                "compare_at_price": null,
                "currency": "COP",
                "cost": null,
                "discount": null
            }
        ]
    }
];

/* recursiveEnqueue(products, shopify_domain, token_shopify, DelaySeconds)
  .then((result) => {
    console.log("Proceso completado:", result);
  })
  .catch((error) => {
    console.error("Error al ejecutar:", error);
  }); */

async function recursiveEnqueueUpdate(products, shopify_domain, token_shopify, DelaySeconds) {
    console.log('Enqueuing...');
    const group = products.splice(0, 30);
    const message = {
        "operation": "update",
        "products": group,
        "shopify_domain": shopify_domain,
        "token_shopify": token_shopify
    };
    const succeed = await sendToSQS([JSON.stringify(message)], DelaySeconds);

    if (products.length > 0) {
        console.log('Actualizando');
        return recursiveEnqueueUpdate(products, shopify_domain, token_shopify, DelaySeconds + 30);
    } else {
        return succeed;
    }
}

async function recursiveEnqueueInventory(products, shopify_domain, token_shopify, DelaySeconds) {
    console.log('Enqueuing...');
    console.log('Llama a funcion AWS de inventario');

    const group = products.splice(0, 30);

    console.log(`📦 Enviando lote de ${group.length} productos con DelaySeconds: ${DelaySeconds}`);
    console.log('📝 Productos en este lote:', JSON.stringify(group, null, 2));

    const message = {
        operation: "updateInventory",
        products: group,
        shopify_domain,
        token_shopify
    };

    console.log('📨 Mensaje enviado a SQS:', JSON.stringify(message, null, 2));

    try {
        const succeed = await sendToSQS([JSON.stringify(message)], DelaySeconds);
        console.log('✅ Resultado de sendToSQS:', succeed);

        if (products.length > 0) {
            console.log(`🔁 ${products.length} productos restantes. Reintentando con DelaySeconds: ${DelaySeconds + 30}`);
            return recursiveEnqueueInventory(products, shopify_domain, token_shopify, DelaySeconds + 30);
        } else {
            console.log('🎉 Todos los productos han sido encolados.');
            return succeed;
        }
    } catch (error) {
        console.error('❌ Error al enviar a SQS:', error);
        throw error;
    }
}



function createHash() {
    let dt = new Date().getTime();
    const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        const r = (dt + Math.random() * 16) % 16 | 0;
        dt = Math.floor(dt / 16);
        return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
    return uuid;
}

module.exports = {
    recursiveEnqueue,
    recursiveEnqueueUpdate,
    recursiveEnqueueInventory
};