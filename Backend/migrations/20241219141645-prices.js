'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('prices', {
      id: {
        allowNull: false,
        unique: true,
        primaryKey: true,
        type: Sequelize.BIGINT,
        autoIncrement: true,
      },
      variant_id: {
        type: Sequelize.BIGINT,
        references: {
          model: 'variants',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      price_list_id: {
        type: Sequelize.BIGINT,
        references: {
          model: 'price_lists',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      price: {
        type: Sequelize.BIGINT,
      },
      compare_at_price: {
        type: Sequelize.BIGINT,
      },
      discount: {
        type: Sequelize.INTEGER,
      },
      cost: {
        type: Sequelize.BIGINT,
      },
      tier: {
        type: Sequelize.STRING,
      },
      currency: {
        type: Sequelize.STRING
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },
  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('prices');
  }
};
