'use strict';
const {
    Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
    class variant extends Model {
        static associate(models) {
            variant.belongsTo(models.product, { foreignKey: 'product_id' });

            variant.hasMany(models.price, { foreignKey: 'variant_id' });
            variant.hasMany(models.variant_image, { foreignKey: 'variant_id' });  // Relación con las imágenes

        }
    };
    variant.init({
        product_id: DataTypes.BIGINT,
        user_id: DataTypes.INTEGER,
        variant_shopify_id: DataTypes.STRING,
        variant_shopify_id_2: DataTypes.BIGINT,
        inventory_item_shopify_id: DataTypes.BIGINT,
        inventory_item_shopify_id_2: DataTypes.BIGINT,
        sku: DataTypes.STRING,
        title: DataTypes.STRING,
        variant_1: DataTypes.STRING,
        option_1: DataTypes.STRING,
        variant_2: DataTypes.STRING,
        option_2: DataTypes.STRING,
        variant_3: DataTypes.STRING,
        option_3: DataTypes.STRING,
        barcode: DataTypes.STRING,
        requires_shipping: DataTypes.BOOLEAN,
        inventory_policy: DataTypes.STRING,
        inventory_quantity: DataTypes.INTEGER,
        inventory_management: DataTypes.STRING,
        fullfilment_service: DataTypes.STRING,
        taxable: DataTypes.BOOLEAN,
        tax_percentage: DataTypes.FLOAT,
        weight: DataTypes.FLOAT,
        weight_unit: DataTypes.STRING,
    }, {
        sequelize,
        modelName: 'variant',
    });
    return variant;
};