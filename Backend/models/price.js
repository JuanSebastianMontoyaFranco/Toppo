'use strict';
const {
    Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
    class price extends Model {
        static associate(models) {
            price.belongsTo(models.variant, { foreignKey: 'variant_id' });
            price.belongsTo(models.price_list, { foreignKey: 'price_list_id' });
        }
    };
    price.init({
        variant_id: DataTypes.BIGINT,
        price_list_id: DataTypes.BIGINT,
        price: DataTypes.BIGINT,
        compare_at_price: DataTypes.BIGINT,
        discount: DataTypes.INTEGER,
        cost: DataTypes.BIGINT,
        tier: DataTypes.STRING,
        currency: DataTypes.STRING,
    }, {
        sequelize,
        modelName: 'price',
    });
    return price;
};