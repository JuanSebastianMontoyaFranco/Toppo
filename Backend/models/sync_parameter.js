'use strict';
const {
    Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
    class sync_parameter extends Model {
        /**
         * Helper method for defining associations.
         * This method is not a part of Sequelize lifecycle.
         * The `models/index` file will call this method automatically.
         */
        static associate(models) {
            // define association here
        }
    };
    sync_parameter.init({
        user_id: DataTypes.INTEGER,
        sync_status: DataTypes.BOOLEAN,
        channels: DataTypes.BOOLEAN,
        check_create: DataTypes.BOOLEAN,
        check_primary: DataTypes.BOOLEAN,
        check_inventory_primary: DataTypes.BOOLEAN,
        check_secondary: DataTypes.BOOLEAN,
        check_inventory_secondary: DataTypes.BOOLEAN,
        title: DataTypes.BOOLEAN,
        product_type: DataTypes.BOOLEAN,
        price: DataTypes.BOOLEAN,
        price_2: DataTypes.BOOLEAN,
        compare_at_price: DataTypes.BOOLEAN,
        compare_at_price_2: DataTypes.BOOLEAN,
        tags: DataTypes.BOOLEAN,
        vendor: DataTypes.BOOLEAN,
        description: DataTypes.BOOLEAN,
        status: DataTypes.BOOLEAN,
        inventory_quantity: DataTypes.BOOLEAN,
        weight: DataTypes.BOOLEAN,
        weight_unit: DataTypes.BOOLEAN,
        security_inventory: DataTypes.BOOLEAN,
        price_list_serpi: DataTypes.INTEGER,
        branch_serpi: DataTypes.INTEGER,
        all_products: DataTypes.BOOLEAN,
        check_price_full: DataTypes.BOOLEAN,
        restriction: DataTypes.BOOLEAN,
        field_restriction: DataTypes.BOOLEAN,
        field_restriction_2: DataTypes.BOOLEAN,
        check_digital: DataTypes.BOOLEAN,
        field_digital: DataTypes.STRING,
    }, {
        sequelize,
        modelName: 'sync_parameter',
    });
    return sync_parameter;
};