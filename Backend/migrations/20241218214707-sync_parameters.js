'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('sync_parameters', {
      id: {
        allowNull: false,
        unique: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
        autoIncrement: true,
      },
      user_id: {
        allowNull: false,
        type: Sequelize.INTEGER,
        references: {
          model: 'users',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      sync_status: {
        type: Sequelize.BOOLEAN,
      },
      channels: {
        type: Sequelize.BOOLEAN,
      },
      check_create: {
        type: Sequelize.BOOLEAN,
      },
      check_primary: {
        type: Sequelize.BOOLEAN,
      },
      check_inventory_primary: {
        type: Sequelize.BOOLEAN,
      },
      check_secondary: {
        type: Sequelize.BOOLEAN,
      },
      check_inventory_secondary: {
        type: Sequelize.BOOLEAN,
      },
      security_inventory: {
        type: Sequelize.BOOLEAN
      },
      title: {
        type: Sequelize.BOOLEAN,
      },
      product_type: {
        type: Sequelize.BOOLEAN
      },
      price: {
        type: Sequelize.BOOLEAN,
      },
      price_2: {
        type: Sequelize.BOOLEAN
      },
      compare_at_price: {
        type: Sequelize.BOOLEAN
      },
      compare_at_price_2: {
        type: Sequelize.BOOLEAN
      },
      tags: {
        type: Sequelize.BOOLEAN
      },
      vendor: {
        type: Sequelize.BOOLEAN
      },
      description: {
        type: Sequelize.BOOLEAN
      },
      status: {
        type: Sequelize.BOOLEAN
      },
      inventory_quantity: {
        type: Sequelize.BOOLEAN
      },
      weight: {
        type: Sequelize.BOOLEAN
      },
      weight_unit: {
        type: Sequelize.STRING
      },
      price_list_serpi: {
        type: Sequelize.INTEGER
      },
      branch_serpi: {
        type: Sequelize.INTEGER
      },
      all_products: {
        type: Sequelize.BOOLEAN
      },
      check_price_full: {
        type: Sequelize.BOOLEAN
      },
      restriction: {
        type: Sequelize.BOOLEAN
      },
      field_restriction: {
        type: Sequelize.STRING
      },
      field_restriction_2: {
        type: Sequelize.STRING
      },
      check_digital: {  
        type: Sequelize.BOOLEAN
      },
      field_digital: {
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
    await queryInterface.dropTable('sync_parameters');
  }
};
