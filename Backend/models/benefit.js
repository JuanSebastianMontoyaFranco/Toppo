'use strict';
const { Model, STRING } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
    class benefit extends Model {
        static associate(models) {
            benefit.belongsTo(models.user, { foreignKey: 'user_id' });
        }
    }
    benefit.init(
        {
            user_id: DataTypes.INTEGER,
            check_benefit: DataTypes.BOOLEAN,
            value: DataTypes.BIGINT,
        },
        {
            sequelize,
            modelName: 'benefit',
        }
    );

    return benefit;
};
