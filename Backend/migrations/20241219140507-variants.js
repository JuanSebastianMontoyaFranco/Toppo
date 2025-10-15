'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('variants', {
      id: {
        allowNull: false,
        unique: true,
        primaryKey: true,
        type: Sequelize.BIGINT,
        autoIncrement: true,
      },
      product_id: {
        type: Sequelize.BIGINT,
        references: {
          model: 'products',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      user_id: {
        type: Sequelize.INTEGER,
      },
      variant_shopify_id: {
        type: Sequelize.STRING,
        unique: true
      },
      variant_shopify_id_2: {
        type: Sequelize.BIGINT,
      },
      inventory_item_shopify_id: {
        type: Sequelize.BIGINT,
        unique: true
      },
      inventory_item_shopify_id_2: {
        type: Sequelize.BIGINT,
        unique: true
      },
      sku: {
        type: Sequelize.STRING,
      },
      title: {
        type: Sequelize.STRING,
      },
      variant_1: {
        type: Sequelize.STRING,
      },
      option_1: {
        type: Sequelize.STRING
      },
      variant_2: {
        type: Sequelize.STRING,
      },
      option_2: {
        type: Sequelize.STRING
      },
      variant_3: {
        type: Sequelize.STRING,
      },
      option_3: {
        type: Sequelize.STRING
      },
      barcode: {
        type: Sequelize.STRING
      },
      requires_shipping: {
        type: Sequelize.BOOLEAN
      },
      inventory_policy: {
        type: Sequelize.STRING
      },
      inventory_quantity: {
        type: Sequelize.INTEGER
      },
      inventory_management: {
        type: Sequelize.STRING
      },
      fullfilment_service: {
        type: Sequelize.STRING
      },
      taxable: {
        type: Sequelize.BOOLEAN
      },
      tax_percentage: {
        type: Sequelize.BOOLEAN
      },
      weight: {
        type: Sequelize.FLOAT
      },
      weight_unit: {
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
    await queryInterface.dropTable('variants');
  }
};
