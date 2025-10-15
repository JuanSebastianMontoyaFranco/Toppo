'use strict';
const { Model, STRING } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
    class location extends Model {
        static associate(models) {
            location.belongsTo(models.user, { foreignKey: 'user_id' });
        }
    }
    location.init(
        {
            user_id: DataTypes.INTEGER,
            shopify_id: DataTypes.BIGINT,
            shopify_id_2: DataTypes.BIGINT,
            name: DataTypes.STRING,
            address: DataTypes.STRING,
            default: DataTypes.BOOLEAN,
        },
        {
            sequelize,
            modelName: 'location',
        }
    );

    return location;
};
